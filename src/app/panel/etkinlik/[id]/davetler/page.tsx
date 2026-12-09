import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { listInvitations } from "@/server/modules/applications/acceptance.service";
import { formatDate } from "@/lib/format";
import { inviteFromWaitlistAction } from "../actions";
import { CATEGORY_LABELS, INVITATION_LABELS } from "../labels";

export const metadata: Metadata = { title: "Davetler" };

export default async function InvitationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  if (!hasEventPermission(actor, id, "invitation.manage")) notFound();

  const { invitations, waitlist, quotas } = await listInvitations(actor, id);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {quotas.map((q) => (
          <div key={q.category} className="rounded-xl border border-border bg-surface p-4">
            <p className="text-sm text-muted">{CATEGORY_LABELS[q.category]}</p>
            <p className="text-2xl font-semibold">{q.taken} / {q.seats}</p>
            <p className="text-xs text-muted">dolu koltuk (bekleyen + onaylanan davet)</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-border bg-surface">
        <h3 className="border-b border-border px-4 py-3 font-medium">Gönderilen davetler</h3>
        {invitations.length === 0 ? (
          <p className="p-4 text-sm text-muted">Henüz davet yok. Sonuçlar açıklandığında asil adaylara davet gider.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Aday</th>
                  <th scope="col" className="px-4 py-2 font-medium">Kategori</th>
                  <th scope="col" className="px-4 py-2 font-medium">Durum</th>
                  <th scope="col" className="px-4 py-2 font-medium">Son tarih</th>
                  <th scope="col" className="px-4 py-2 font-medium">Kaynak</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((i) => (
                  <tr key={i.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2">{i.application.fullName}<div className="text-xs text-muted">{i.application.email}</div></td>
                    <td className="px-4 py-2">{CATEGORY_LABELS[i.application.category]}</td>
                    <td className="px-4 py-2">{INVITATION_LABELS[i.status]}</td>
                    <td className="px-4 py-2">{formatDate(i.expiresAt)}</td>
                    <td className="px-4 py-2 text-muted">{i.fromWaitlist ? "Yedekten" : "Asil"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface">
        <h3 className="border-b border-border px-4 py-3 font-medium">Davet edilmemiş yedekler</h3>
        <p className="px-4 pt-3 text-xs text-muted">
          Boşalan yerler otomatik olarak en yüksek puanlı yedeğe aktarılır. Gerekirse buradan elle davet edebilirsiniz
          (kontenjan doluysa işlem reddedilir).
        </p>
        {waitlist.length === 0 ? (
          <p className="p-4 text-sm text-muted">Yedek listede bekleyen aday yok.</p>
        ) : (
          <ul className="divide-y divide-border">
            {waitlist.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>{w.fullName} <span className="text-muted">· {CATEGORY_LABELS[w.category]} · {w.computedScore ?? "puansız"}</span></span>
                <ActionForm
                  action={inviteFromWaitlistAction}
                  hidden={{ eventId: id, applicationId: w.id }}
                  submitLabel="Davet et"
                  variant="secondary"
                  confirmText={`${w.fullName} davet edilsin mi?`}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
