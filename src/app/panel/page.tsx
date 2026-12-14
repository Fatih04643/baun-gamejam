import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { listEventsForActor } from "@/server/modules/events/events.service";
import { formatDate, ROLE_LABELS, STATUS_LABELS } from "@/lib/format";
import { StatusButton } from "./status-button";
import { ActionForm } from "@/components/action-form";
import { listMyInvitations } from "@/server/modules/applications/acceptance.service";
import { respondInvitationAction } from "./actions";

export const metadata: Metadata = { title: "Panel" };

export default async function PanelPage() {
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  const [events, invitations] = await Promise.all([listEventsForActor(actor), listMyInvitations(actor.userId)]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Panel</h1>
          <p className="text-sm text-muted">
            {actor.isSystemAdmin ? "Sistem yöneticisi · tüm etkinlikler" : "Görev aldığınız etkinlikler"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/panel/duyurular" className="rounded-md border border-border px-3 py-2 hover:border-brand">Duyurular</Link>
          <Link href="/panel/bildirimler" className="rounded-md border border-border px-3 py-2 hover:border-brand">Bildirimler</Link>
          <Link href="/panel/belgeler" className="rounded-md border border-border px-3 py-2 hover:border-brand">Belgelerim</Link>
          {actor.isSystemAdmin && (
            <Link href="/panel/yonetim/eposta-sablonlari" className="rounded-md border border-border px-3 py-2 hover:border-brand">E-posta şablonları</Link>
          )}
          {actor.isSystemAdmin && (
            <Link href="/panel/etkinlik/yeni" className="rounded-md bg-brand px-4 py-2 font-medium text-brand-contrast">
              Yeni etkinlik
            </Link>
          )}
        </div>
      </div>

      {invitations.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Katılım davetlerim</h2>
          {invitations.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4">
              <div>
                <p className="font-medium">{inv.application.event.name}</p>
                <p className="text-sm text-muted">
                  {inv.application.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı"} ·{" "}
                  {inv.status === "PENDING"
                    ? `Son onay tarihi: ${formatDate(inv.expiresAt)}`
                    : { CONFIRMED: "Katılımınızı onayladınız", DECLINED: "Daveti reddettiniz", EXPIRED: "Onay süresi doldu" }[inv.status]}
                </p>
              </div>
              {inv.status === "PENDING" && (
                <div className="flex gap-2">
                  <ActionForm
                    action={respondInvitationAction}
                    hidden={{ invitationId: inv.id, accept: "1" }}
                    submitLabel="Katılımımı onayla"
                  />
                  <ActionForm
                    action={respondInvitationAction}
                    hidden={{ invitationId: inv.id, accept: "0" }}
                    submitLabel="Katılmayacağım"
                    variant="danger"
                    confirmText="Daveti reddederseniz yeriniz yedek listedeki adaya verilecek. Emin misiniz?"
                  />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">
          Henüz görev aldığınız bir etkinlik yok.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Etkinlik</th>
                <th scope="col" className="px-4 py-3 font-medium">Yıl</th>
                <th scope="col" className="px-4 py-3 font-medium">Durum</th>
                <th scope="col" className="px-4 py-3 font-medium">Başvuru</th>
                <th scope="col" className="px-4 py-3 font-medium">Rolüm</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => {
                const canChange = hasEventPermission(actor, event.id, "event.changeStatus");
                const roles = "members" in event && Array.isArray(event.members) ? event.members : [];
                return (
                  <tr key={event.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/etkinlik/${event.slug}`} className="font-medium hover:text-brand">{event.name}</Link>
                    </td>
                    <td className="px-4 py-3">{event.year}</td>
                    <td className="px-4 py-3">{STATUS_LABELS[event.status]}</td>
                    <td className="px-4 py-3">{event._count.applications}</td>
                    <td className="px-4 py-3 text-muted">
                      {actor.isSystemAdmin ? "Yönetici" : roles.map((m) => ROLE_LABELS[m.role]).join(", ")}
                    </td>
                    <td className="px-4 py-3">
                      {(canChange || hasEventPermission(actor, event.id, "event.viewInternal")) && (
                        <div className="flex justify-end gap-2">
                          {hasEventPermission(actor, event.id, "event.viewInternal") && (
                            <Link href={`/panel/egitim/${event.id}`} className="rounded-md border border-border px-3 py-1 text-sm hover:border-brand">
                              Eğitim kampı
                            </Link>
                          )}
                          {hasEventPermission(actor, event.id, "event.viewInternal") && (
                            <Link href={`/panel/jam/${event.id}`} className="rounded-md border border-border px-3 py-1 text-sm hover:border-brand">
                              Game Jam
                            </Link>
                          )}
                          {hasEventPermission(actor, event.id, "event.viewInternal") && (
                            <Link href={`/panel/medya/${event.id}`} className="rounded-md border border-border px-3 py-1 text-sm hover:border-brand">
                              Medya
                            </Link>
                          )}
                          {hasEventPermission(actor, event.id, "application.list") && (
                            <Link href={`/panel/etkinlik/${event.id}`} className="rounded-md border border-border px-3 py-1 text-sm hover:border-brand">
                              Yönet
                            </Link>
                          )}
                          {canChange && event.status === "DRAFT" && <StatusButton eventId={event.id} to="PUBLISHED" />}
                          {canChange && event.status === "PUBLISHED" && <StatusButton eventId={event.id} to="DRAFT" />}
                          {canChange && event.status === "PUBLISHED" && <StatusButton eventId={event.id} to="ARCHIVED" />}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
