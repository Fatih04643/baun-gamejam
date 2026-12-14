import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { listMyAnnouncements } from "@/server/modules/notifications/notifications.service";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Duyurular" };

/** Kullanıcının etkinliklerinde, rolüne yönelik yayınlanmış duyurular. */
export default async function MyAnnouncementsPage() {
  const actor = await getActor((await requirePageSession()).user);
  const items = await listMyAnnouncements(actor, { take: 50 });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Duyurular</h1>
      {items.length === 0 && <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Duyuru yok.</p>}
      {items.map((a) => (
        <article key={a.id} className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted">{a.event?.name} · {a.publishedAt ? formatDateTime(a.publishedAt) : ""}</p>
          <h2 className="font-semibold">{a.title}</h2>
          <p className="mt-2 whitespace-pre-line text-sm">{a.body}</p>
        </article>
      ))}
    </div>
  );
}
