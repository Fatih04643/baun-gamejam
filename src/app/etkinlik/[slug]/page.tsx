import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isApplicationOpen } from "@/server/modules/applications/applications.rules";
import { getPublicEvent } from "@/server/modules/events/events.service";
import { getEventArchive } from "@/server/modules/archive/archive.service";
import { listPublicAnnouncements } from "@/server/modules/notifications/notifications.service";
import { formatDate, formatDateTime, PHASE_LABELS } from "@/lib/format";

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
  const [archive, announcements] = await Promise.all([getEventArchive(event.id), listPublicAnnouncements(event.id)]);
  const showArchive = event.status === "ARCHIVED" || !!archive.results;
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
        <Link
          href={`/etkinlik/${event.slug}/galeri`}
          className="ml-3 mt-6 inline-block rounded-md border border-white/70 px-5 py-2.5 font-semibold text-white hover:bg-white/10"
        >
          Galeri
        </Link>
      </header>

      {announcements.length > 0 && (
        <section aria-labelledby="duyurular" className="space-y-3">
          <h2 id="duyurular" className="text-xl font-semibold">Duyurular</h2>
          {announcements.map((a) => (
            <article key={a.id} className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs text-muted">{a.publishedAt ? formatDateTime(a.publishedAt) : ""}</p>
              <h3 className="font-medium">{a.title}</h3>
              <p className="mt-1 whitespace-pre-line text-sm text-muted">{a.body}</p>
            </article>
          ))}
        </section>
      )}

      {showArchive && (
        <section aria-labelledby="ozet" className="space-y-3">
          <h2 id="ozet" className="text-xl font-semibold">Etkinlik özeti</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {([
              ["Başvuru", archive.stats.applications],
              ["Katılımcı", archive.stats.participants],
              ["Takım", archive.stats.teams],
              ["Oyun", archive.stats.games],
              ["Eğitim saati", archive.stats.trainingHours],
              ["Fotoğraf/video", archive.stats.photos],
              ["Halk oyu", archive.stats.votes],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-surface p-3 text-center">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums" style={{ color: "var(--event-primary)" }}>{value}</dd>
              </div>
            ))}
          </dl>
          {archive.theme && (
            <p className="rounded-lg border border-border bg-surface p-4">
              <span className="text-sm text-muted">Yarışma teması: </span>
              <strong>{archive.theme.title}</strong>
              {archive.theme.description && <span className="block text-sm text-muted">{archive.theme.description}</span>}
            </p>
          )}
          {archive.results && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {archive.results.categories.map((c) => (
                <div key={c.id} className="rounded-lg border border-border bg-surface p-4">
                  <p className="font-medium">{c.name}</p>
                  <ol className="mt-1 space-y-0.5 text-sm">
                    {c.results.filter((r) => r.rank <= c.winners).map((r) => (
                      <li key={r.game.slug}>
                        {r.rank}.{" "}
                        {r.game.publishedAt ? <Link href={`/oyun/${r.game.slug}`} className="hover:text-brand">{r.game.title}</Link> : r.game.title}
                        <span className="text-muted"> · {r.game.team.name}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showArchive && archive.teams.length > 0 && (
        <section aria-labelledby="takimlar" className="space-y-3">
          <h2 id="takimlar" className="text-xl font-semibold">Takımlar</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {archive.teams.map((t) => (
              <li key={t.id} className="rounded-lg border border-border bg-surface p-4">
                <p className="font-medium">{t.number}. {t.name}</p>
                <p className="text-sm text-muted">{t.members.join(", ")}</p>
                {t.game && <Link href={`/oyun/${t.game.slug}`} className="text-sm hover:text-brand">🎮 {t.game.title}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {showArchive && (
        <section aria-labelledby="ekip" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <h2 id="ekip" className="sr-only">Organizasyon ekibi</h2>
          {([
            ["Organizatörler", archive.people.organizers],
            ["Eğitmenler", archive.people.instructors],
            ["Yardımcı eğitmenler", archive.people.assistants],
            ["Jüri", archive.people.jury],
          ] as const).filter(([, list]) => list.length > 0).map(([label, list]) => (
            <div key={label} className="rounded-lg border border-border border-l-4 bg-surface p-4" style={{ borderLeftColor: "var(--event-primary)" }}>
              <h3 className="font-medium">{label}</h3>
              <p className="text-sm text-muted">{list.join(", ")}</p>
            </div>
          ))}
        </section>
      )}

      {showArchive && archive.trainings.length > 0 && (
        <section aria-labelledby="program" className="space-y-3">
          <h2 id="program" className="text-xl font-semibold">Eğitim programı</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {archive.trainings.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                <span className="font-medium">{t.title}</span>
                <span className="text-muted">{formatDateTime(t.startsAt)} · {t.location}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {archive.photos.length > 0 && (
        <section aria-labelledby="fotograflar" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="fotograflar" className="text-xl font-semibold">Fotoğraflar ve videolar</h2>
            <Link href={`/etkinlik/${event.slug}/galeri`} className="text-sm hover:text-brand">Tümü →</Link>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {archive.photos.map((p) => (
              <li key={p.id}>
                {p.kind === "PHOTO" && p.thumbFileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/dosya/${p.thumbFileId}`} alt={p.caption || "Etkinlik fotoğrafı"} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
                ) : (
                  <a href={p.videoUrl ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="flex aspect-square w-full items-center justify-center rounded-lg bg-border/40 text-2xl" aria-label={`Video: ${p.caption}`}>▶</a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {archive.sponsors.length > 0 && (
        <section aria-labelledby="sponsorlar" className="space-y-3">
          <h2 id="sponsorlar" className="text-xl font-semibold">Sponsorlar ve destekçiler</h2>
          <ul className="flex flex-wrap gap-3">
            {archive.sponsors.map((s) => {
              const content = (
                <>
                  {s.logoFileId && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/dosya/${s.logoFileId}`} alt="" className="h-10 w-10 object-contain" />
                  )}
                  <span>
                    <span className="block font-medium">{s.name}</span>
                    <span className="block text-xs text-muted">{s.category}</span>
                  </span>
                </>
              );
              return (
                <li key={s.id}>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow sponsored" className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2 hover:border-brand">{content}</a>
                  ) : (
                    <span className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2">{content}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {event.phases.length > 0 && (
        <section aria-labelledby="takvim">
          <h2 id="takvim" className="mb-4 text-xl font-semibold">Takvim</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {event.phases.map((phase) => (
              <li key={phase.id} className="rounded-lg border border-border border-l-4 bg-surface p-4" style={{ borderLeftColor: "var(--event-primary)" }}>
                <p className="font-medium">{PHASE_LABELS[phase.type]}</p>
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
