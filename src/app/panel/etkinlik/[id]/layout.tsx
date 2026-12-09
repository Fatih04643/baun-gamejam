import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { STATUS_LABELS } from "@/lib/format";
import { EventTabs } from "./tabs";

type Props = { children: React.ReactNode; params: Promise<{ id: string }> };

/** Organizatör yönetim alanı: yetkisi olmayan kullanıcı için etkinlik "yok" sayılır. */
export default async function EventManageLayout({ children, params }: Props) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  if (!hasEventPermission(actor, id, "application.list")) notFound();

  const event = await db.event.findUnique({
    where: { id },
    select: { id: true, name: true, year: true, slug: true, status: true, decisionsPublishedAt: true },
  });
  if (!event) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/panel" className="text-sm text-muted hover:text-brand">← Panel</Link>
          <h1 className="text-2xl font-semibold">{event.name}</h1>
          <p className="text-sm text-muted">
            {event.year} · {STATUS_LABELS[event.status]}
            {event.decisionsPublishedAt ? " · Sonuçlar açıklandı" : ""}
          </p>
        </div>
        <Link href={`/etkinlik/${event.slug}`} className="text-sm text-muted hover:text-brand">Genel sayfayı gör ↗</Link>
      </div>
      <EventTabs eventId={event.id} />
      {children}
    </div>
  );
}
