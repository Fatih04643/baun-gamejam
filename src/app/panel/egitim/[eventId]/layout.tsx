import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { SubTabs } from "@/components/sub-tabs";

type Props = { children: React.ReactNode; params: Promise<{ eventId: string }> };

/** Eğitim alanı: etkinliğin tüm üyeleri (katılımcı, eğitmen, organizatör) programı görür. */
export default async function TrainingLayout({ children, params }: Props) {
  const { eventId } = await params;
  if (!z.uuid().safeParse(eventId).success) notFound();
  const actor = await getActor((await requirePageSession()).user);
  if (!hasEventPermission(actor, eventId, "event.viewInternal")) notFound();
  const event = await db.event.findUnique({ where: { id: eventId }, select: { name: true } });
  if (!event) notFound();

  const base = `/panel/egitim/${eventId}`;
  const tabs = [
    { href: base, label: "Eğitim programı", exact: true },
    ...(hasEventPermission(actor, eventId, "training.attend") ? [{ href: `${base}/devam`, label: "Devam durumum" }] : []),
    ...(hasEventPermission(actor, eventId, "fee.viewOwn") ? [{ href: `${base}/hakedislerim`, label: "Hakedişlerim" }] : []),
    ...(hasEventPermission(actor, eventId, "training.manage") ? [{ href: `/panel/etkinlik/${eventId}/egitimler`, label: "Yönetim ↗" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel" className="text-sm text-muted hover:text-brand">← Panel</Link>
        <h1 className="text-2xl font-semibold">{event.name} — Eğitim kampı</h1>
      </div>
      <SubTabs tabs={tabs} label="Eğitim kampı" />
      {children}
    </div>
  );
}
