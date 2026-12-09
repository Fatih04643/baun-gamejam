import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { listEventsForActor } from "@/server/modules/events/events.service";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/format";
import { StatusButton } from "./status-button";

export const metadata: Metadata = { title: "Panel" };

export default async function PanelPage() {
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  const events = await listEventsForActor(actor);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Panel</h1>
          <p className="text-sm text-muted">
            {actor.isSystemAdmin ? "Sistem yöneticisi · tüm etkinlikler" : "Görev aldığınız etkinlikler"}
          </p>
        </div>
        {actor.isSystemAdmin && (
          <Link href="/panel/etkinlik/yeni" className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-brand-contrast">
            Yeni etkinlik
          </Link>
        )}
      </div>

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
                      {canChange && (
                        <div className="flex justify-end gap-2">
                          {event.status === "DRAFT" && <StatusButton eventId={event.id} to="PUBLISHED" />}
                          {event.status === "PUBLISHED" && <StatusButton eventId={event.id} to="DRAFT" />}
                          {event.status === "PUBLISHED" && <StatusButton eventId={event.id} to="ARCHIVED" />}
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
