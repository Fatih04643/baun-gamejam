import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isApplicationOpen } from "@/server/modules/applications/applications.rules";
import { getPublicEvent } from "@/server/modules/events/events.service";
import { formatDate, PHASE_LABELS } from "@/lib/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  return { title: event?.name ?? "Etkinlik bulunamadı" };
}

export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  if (!event) notFound();

  const applicationOpen = isApplicationOpen(event);
  const theme = event.activeTheme;
  // Renkler kayıt sırasında #RRGGBB olarak doğrulandığı için stil enjeksiyonu mümkün değildir.
  const themeStyle = theme
    ? ({
        "--event-primary": theme.primaryColor,
        "--event-secondary": theme.secondaryColor,
        "--event-bg": theme.backgroundColor,
        fontFamily: `"${theme.fontFamily}", ui-sans-serif, system-ui, sans-serif`,
      } as React.CSSProperties)
    : undefined;

  return (
    <article style={themeStyle} className="space-y-10">
      <header
        className="rounded-2xl p-8 text-white sm:p-12"
        style={{ background: "linear-gradient(135deg, var(--event-bg, #0b1120), var(--event-primary, #0f766e))" }}
      >
        <p className="text-sm opacity-80">
          {event.year}
          {event.location ? ` · ${event.location}` : ""}
          {event.status === "ARCHIVED" ? " · Arşiv" : ""}
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{event.name}</h1>
        <p className="mt-4 max-w-2xl whitespace-pre-line opacity-90">{event.description}</p>
        {event.status === "PUBLISHED" && (
          <Link
            href={`/etkinlik/${event.slug}/basvuru`}
            className="mt-6 inline-block rounded-md bg-white px-5 py-2.5 font-semibold text-slate-900 hover:bg-white/90"
          >
            {applicationOpen ? "Başvur" : "Başvuru durumumu görüntüle"}
          </Link>
        )}
        <Link
          href={`/etkinlik/${event.slug}/oyunlar`}
          className="ml-3 mt-6 inline-block rounded-md border border-white/70 px-5 py-2.5 font-semibold text-white hover:bg-white/10"
        >
          Oyunlar ve sonuçlar
        </Link>
      </header>

      {event.phases.length > 0 && (
        <section aria-labelledby="takvim">
          <h2 id="takvim" className="mb-4 text-xl font-semibold">Takvim</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {event.phases.map((phase) => (
              <li key={phase.id} className="rounded-lg border border-border bg-surface p-4">
                <p className="font-medium" style={{ color: "var(--event-primary)" }}>{PHASE_LABELS[phase.type]}</p>
                <p className="text-sm text-muted">{formatDate(phase.startsAt)} – {formatDate(phase.endsAt)}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {event.quotas.length > 0 && (
        <section aria-labelledby="kontenjan">
          <h2 id="kontenjan" className="mb-4 text-xl font-semibold">Kontenjan</h2>
          <ul className="flex flex-wrap gap-3">
            {event.quotas.map((q) => (
              <li key={q.category} className="rounded-lg border border-border bg-surface px-4 py-2 text-sm">
                {q.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı"}: <strong>{q.seats}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {event.rules && (
        <section aria-labelledby="kurallar">
          <h2 id="kurallar" className="mb-4 text-xl font-semibold">Kurallar</h2>
          <p className="whitespace-pre-line text-muted">{event.rules}</p>
        </section>
      )}

      {event.faqs.length > 0 && (
        <section aria-labelledby="sss">
          <h2 id="sss" className="mb-4 text-xl font-semibold">Sık sorulan sorular</h2>
          <div className="space-y-2">
            {event.faqs.map((faq) => (
              <details key={faq.id} className="rounded-lg border border-border bg-surface p-4">
                <summary className="cursor-pointer font-medium">{faq.question}</summary>
                <p className="mt-2 whitespace-pre-line text-muted">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
