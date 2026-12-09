import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listAssignableStaff, listTrainingSessions } from "@/server/modules/training/training.service";
import { formatDateTime, formatMinutes, formatTime, toIstanbulLocalInput } from "@/lib/format";
import { STAFF_ROLE_LABELS } from "@/app/panel/egitim/labels";
import { CancelSessionForm, SessionForm } from "./session-form";

export const metadata: Metadata = { title: "Eğitim planlama" };

export default async function TrainingManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const [sessions, staff] = await Promise.all([
    orNotFound(listTrainingSessions(actor, id)),
    orNotFound(listAssignableStaff(actor, id)),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{sessions.length} eğitim · Takvim görünümü katılımcı ve eğitmenlerle paylaşılır.</p>
        <Link href={`/panel/egitim/${id}`} className="text-sm text-brand underline">Takvim görünümünü aç</Link>
      </div>

      <details className="rounded-xl border border-dashed border-border p-4">
        <summary className="cursor-pointer font-medium">Yeni eğitim ekle</summary>
        <div className="mt-3">
          <SessionForm eventId={id} staff={staff} />
        </div>
      </details>

      <ul className="space-y-3">
        {sessions.map((s) => (
          <li key={s.id} className={`rounded-xl border border-border bg-surface p-4 ${s.status === "CANCELLED" ? "opacity-70" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  {s.title}
                  {s.status === "CANCELLED" && <span className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">İptal</span>}
                </p>
                <p className="text-sm text-muted">
                  {formatDateTime(s.startsAt)} – {formatTime(s.endsAt)} · {formatMinutes(s.plannedMinutes)} · {s.location}
                </p>
                <p className="text-sm">
                  {s.staff.length ? s.staff.map((st) => `${st.user.fullName} (${STAFF_ROLE_LABELS[st.role]})`).join(", ") : <span className="text-danger">Görevli atanmadı</span>}
                </p>
              </div>
              <div className="flex gap-3 text-sm">
                <Link href={`/panel/egitim/${id}/${s.id}`} className="text-brand underline">Ayrıntı</Link>
                {s.status !== "CANCELLED" && <Link href={`/panel/egitim/${id}/${s.id}/yoklama`} className="text-brand underline">Yoklama</Link>}
              </div>
            </div>
            {s.status === "CANCELLED" ? (
              <p className="mt-2 text-sm text-danger">İptal gerekçesi: {s.cancelReason}</p>
            ) : (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-muted">Düzenle / iptal et</summary>
                <div className="mt-3 space-y-4">
                  <SessionForm
                    eventId={id}
                    staff={staff}
                    defaults={{
                      id: s.id,
                      title: s.title,
                      description: s.description,
                      location: s.location,
                      startsAt: toIstanbulLocalInput(s.startsAt),
                      endsAt: toIstanbulLocalInput(s.endsAt),
                      staff: s.staff.map((st) => st.userId),
                    }}
                  />
                  <CancelSessionForm eventId={id} sessionId={s.id} />
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
