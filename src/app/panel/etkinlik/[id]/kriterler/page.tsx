import type { Metadata } from "next";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { getCriteria } from "@/server/modules/applications/evaluation.service";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { CriteriaEditor } from "./criteria-editor";

export const metadata: Metadata = { title: "Değerlendirme kriterleri" };

export default async function CriteriaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  const [criteria, event] = await Promise.all([
    getCriteria(actor, id),
    db.event.findUnique({ where: { id }, select: { settings: true, decisionsPublishedAt: true, status: true } }),
  ]);
  const settings = parseEventSettings(event?.settings);
  const editable = hasEventPermission(actor, id, "event.update") && !event?.decisionsPublishedAt && event?.status !== "ARCHIVED";

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-surface p-5 text-sm">
        <h3 className="mb-2 font-medium">Seçim kuralları (etkinlik ayarı)</h3>
        <ul className="list-inside list-disc text-muted">
          <li>Öncelikli sınıflar: {settings.selection.priorityClassYears.join(", ")}. sınıf (+{settings.selection.classPriorityBonus} puan)</li>
          <li>Önceki dönemde kabul edilmeyenler: +{settings.selection.previouslyRejectedBonus} puan</li>
          <li>Eşitlikte: öncelikli sınıf, ardından erken başvuru</li>
          <li>Katılım onayı süresi: {settings.invitation.responseDays} gün</li>
        </ul>
      </section>
      <CriteriaEditor eventId={id} initial={criteria.map(({ key, name, weight, minScore, maxScore }) => ({ key, name, weight, minScore, maxScore }))} editable={editable} />
    </div>
  );
}
