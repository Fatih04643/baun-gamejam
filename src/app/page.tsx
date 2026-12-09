import Link from "next/link";
import { listPublicEvents } from "@/server/modules/events/events.service";
import { formatDate, PHASE_LABELS, STATUS_LABELS } from "@/lib/format";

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
            const application = event.phases.find((p) => p.type === "APPLICATION");
            return (
              <li key={event.id}>
                <Link
                  href={`/etkinlik/${event.slug}`}
                  className="flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-5 transition hover:border-brand"
                  style={{ borderTop: `4px solid ${event.activeTheme?.primaryColor ?? "var(--brand)"}` }}
                >
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{event.year}</span>
                    <span className="rounded-full border border-border px-2 py-0.5">{STATUS_LABELS[event.status]}</span>
                  </div>
                  <h2 className="text-lg font-semibold">{event.name}</h2>
                  <p className="line-clamp-3 text-sm text-muted">{event.description}</p>
                  {application && (
                    <p className="mt-auto text-xs text-muted">
                      {PHASE_LABELS.APPLICATION}: {formatDate(application.startsAt)} – {formatDate(application.endsAt)}
                    </p>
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
