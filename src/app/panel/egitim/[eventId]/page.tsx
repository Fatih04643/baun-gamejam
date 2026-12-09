import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { listTrainingSessions } from "@/server/modules/training/training.service";
import { groupByDay } from "@/server/modules/training/training.rules";
import { formatMinutes, formatTime } from "@/lib/format";

export const metadata: Metadata = { title: "Eğitim programı" };

const dayFormatter = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Istanbul" });

/** Takvim görünümü: günlere göre gruplanmış eğitim programı. */
export default async function TrainingCalendarPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const sessions = await listTrainingSessions(actor, eventId);
  const days = groupByDay(sessions);
  const now = new Date();

  if (days.length === 0) {
    return <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Henüz planlanmış eğitim yok.</p>;
  }

  return (
    <div className="space-y-8">
      {days.map(({ day, items }) => (
        <section key={day} aria-labelledby={`gun-${day}`}>
          <h2 id={`gun-${day}`} className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            {dayFormatter.format(items[0]!.startsAt)}
          </h2>
          <ol className="space-y-3">
            {items.map((s) => {
              const live = s.status === "SCHEDULED" && s.startsAt <= now && now <= s.endsAt;
              return (
                <li key={s.id}>
                  <Link
                    href={`/panel/egitim/${eventId}/${s.id}`}
                    className={`grid gap-1 rounded-xl border bg-surface p-4 hover:border-brand sm:grid-cols-[7rem_1fr] ${s.status === "CANCELLED" ? "border-border opacity-60" : live ? "border-brand" : "border-border"}`}
                  >
                    <div className="text-sm">
                      <span className="font-semibold">{formatTime(s.startsAt)}</span>
                      <span className="text-muted"> – {formatTime(s.endsAt)}</span>
                      <div className="text-xs text-muted">{formatMinutes(s.plannedMinutes)}</div>
                    </div>
                    <div>
                      <p className="font-medium">
                        {s.title}
                        {live && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs text-brand-contrast">Şimdi</span>}
                        {s.status === "CANCELLED" && <span className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">İptal</span>}
                        {s.isMine && <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs text-muted">Görevlisiniz</span>}
                      </p>
                      <p className="text-sm text-muted">
                        {s.location}
                        {s.staff.length > 0 && ` · ${s.staff.map((st) => st.user.fullName).join(", ")}`}
                      </p>
                      {s.status === "CANCELLED" && s.cancelReason && <p className="text-sm text-danger">{s.cancelReason}</p>}
                      <p className="text-xs text-muted">{s._count.materials} materyal · {s._count.questions} soru</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
