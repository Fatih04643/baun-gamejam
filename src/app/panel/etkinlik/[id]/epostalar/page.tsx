import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { listEventEmails } from "@/server/modules/notifications/email-monitor.service";
import { formatDate } from "@/lib/format";
import { retryEmailAction } from "../actions";
import { EMAIL_STATUS_LABELS } from "../labels";

export const metadata: Metadata = { title: "E-postalar" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ durum?: string }> };

export default async function EmailsPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { durum } = await searchParams;
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  if (!hasEventPermission(actor, id, "email.monitor")) notFound();

  const { items, counts } = await listEventEmails(actor, id, durum);

  return (
    <div className="space-y-4">
      <nav aria-label="Durum filtresi" className="flex flex-wrap gap-2 text-sm">
        <Link href="?" className={`rounded-full border px-3 py-1 ${!durum ? "border-brand text-brand" : "border-border"}`}>Tümü</Link>
        {Object.entries(EMAIL_STATUS_LABELS).map(([status, label]) => (
          <Link
            key={status}
            href={`?durum=${status}`}
            className={`rounded-full border px-3 py-1 ${durum === status ? "border-brand text-brand" : "border-border"}`}
          >
            {label} ({counts[status] ?? 0})
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Kayıt yok.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Alıcı</th>
                <th scope="col" className="px-4 py-2 font-medium">Konu</th>
                <th scope="col" className="px-4 py-2 font-medium">Durum</th>
                <th scope="col" className="px-4 py-2 font-medium">Deneme</th>
                <th scope="col" className="px-4 py-2 font-medium">Oluşturma</th>
                <th scope="col" className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id} className="border-b border-border align-top last:border-0">
                  <td className="px-4 py-2 break-all">{m.toEmail}</td>
                  <td className="px-4 py-2">
                    {m.subject}
                    {m.lastError && <div className="text-xs text-danger">{m.lastError}</div>}
                  </td>
                  <td className="px-4 py-2">{EMAIL_STATUS_LABELS[m.status]}{m.sentAt && <div className="text-xs text-muted">{formatDate(m.sentAt)}</div>}</td>
                  <td className="px-4 py-2">{m.attempts}</td>
                  <td className="px-4 py-2 text-muted">{formatDate(m.createdAt)}</td>
                  <td className="px-4 py-2">
                    {m.status === "FAILED" && (
                      <ActionForm action={retryEmailAction} hidden={{ eventId: id, emailId: m.id }} submitLabel="Yeniden gönder" variant="secondary" successText="Kuyruğa alındı." />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
