import Link from "next/link";
import { listPublicEvents } from "@/server/modules/events/events.service";
import { describeEventStage } from "@/lib/event-stage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const events = await listPublicEvents();

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Oyun Geliştirme Kampı ve Game Jam</h1>
        <p className="max-w-2xl text-muted">
          Balıkesir Üniversitesi öğrencileri için eğitim kampları ve oyun geliştirme yarışmaları.
        </p>
      </section>

      {events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">
          Henüz yayınlanmış bir etkinlik yok.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => {
            const stage = describeEventStage(event.status, event.phases);
            return (
              <li key={event.id}>
                <Link
                  href={`/etkinlik/${event.slug}`}
                  className="flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-5 transition hover:border-brand"
                  style={{ borderTop: `4px solid ${event.activeTheme?.primaryColor ?? "var(--brand)"}` }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>{event.year}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 ${stage.active ? "border-brand font-medium text-text" : "border-border"}`}
                    >
                      {stage.badge}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold">{event.name}</h2>
                  <p className="line-clamp-3 text-sm text-muted">{event.description}</p>
                  {(stage.current || stage.next) && (
                    <div className="mt-auto space-y-0.5 text-xs text-muted">
                      {stage.current && <p className="font-medium text-text">{stage.current}</p>}
                      {stage.next && <p>{stage.next}</p>}
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
