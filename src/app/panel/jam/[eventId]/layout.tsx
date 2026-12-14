import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { findMyMembership } from "@/server/modules/jam/jam.access";
import { SubTabs } from "@/components/sub-tabs";

type Props = { children: React.ReactNode; params: Promise<{ eventId: string }> };

/** Game Jam alanı: katılımcı, jüri, eğitmen ve organizatör. Sekmeler role ve takım üyeliğine göre gösterilir. */
export default async function JamLayout({ children, params }: Props) {
  const { eventId } = await params;
  if (!z.uuid().safeParse(eventId).success) notFound();
  const actor = await getActor((await requirePageSession()).user);
  if (!hasEventPermission(actor, eventId, "event.viewInternal")) notFound();
  const event = await db.event.findUnique({ where: { id: eventId }, select: { name: true } });
  if (!event) notFound();
  const membership = await findMyMembership(db, actor, eventId);

  const base = `/panel/jam/${eventId}`;
  const can = (p: Parameters<typeof hasEventPermission>[2]) => hasEventPermission(actor, eventId, p);
  const tabs = [
    { href: base, label: "Game Jam", exact: true },
    ...(can("team.participate") ? [{ href: `${base}/girdiler`, label: "Yaratıcı girdilerim" }] : []),
    ...(membership ? [{ href: `${base}/takim`, label: "Takımım" }, { href: `${base}/oyun`, label: "Oyunumuz" }] : []),
    ...(can("support.respond") ? [{ href: `${base}/destek`, label: "Destek talepleri" }] : []),
    ...(can("jury.evaluate") ? [{ href: `${base}/juri`, label: "Jüri değerlendirmesi" }] : []),
    ...(can("jam.manage") ? [{ href: `/panel/etkinlik/${eventId}/gamejam`, label: "Yönetim ↗" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/panel" className="text-sm text-muted hover:text-brand">← Panel</Link>
        <h1 className="text-2xl font-semibold">{event.name} — Game Jam</h1>
      </div>
      <SubTabs tabs={tabs} label="Game Jam" />
      {children}
    </div>
  );
}
