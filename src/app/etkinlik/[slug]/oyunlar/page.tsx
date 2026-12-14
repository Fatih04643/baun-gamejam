import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicEvent } from "@/server/modules/events/events.service";
import { getPublicJam } from "@/server/modules/jam/jam.service";
import { listPublicGames } from "@/server/modules/jam/games.service";
import { getPublicResults } from "@/server/modules/jam/jury.service";
import { getVoteCounts } from "@/server/modules/jam/voting.service";
import { formatDateTime } from "@/lib/format";
import { AWARD_KIND_LABELS } from "@/app/panel/jam/labels";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug);
  return { title: event ? `${event.name} — Oyunlar` : "Etkinlik bulunamadı" };
}

/** Herkese açık oyun galerisi; sonuçlar yalnızca açıklandıktan sonra (dondurulmuş haliyle) görünür. */
export default async function PublicGamesPage({ params }: Props) {
  const event = await getPublicEvent((await params).slug);
  if (!event) notFound();
  const [jam, games, results, votes] = await Promise.all([getPublicJam(event.id), listPublicGames(event.id), getPublicResults(event.id), getVoteCounts(null, event.id)]);
  const now = new Date();
  const votingOpen = !!jam?.votingStartsAt && !!jam.votingEndsAt && now >= jam.votingStartsAt && now <= jam.votingEndsAt;

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/etkinlik/${event.slug}`} className="text-sm text-muted hover:text-brand">← {event.name}</Link>
        <h1 className="text-3xl font-bold">Oyunlar</h1>
        {jam?.theme && <p className="mt-1 text-lg">Tema: <strong className="text-brand">{jam.theme.title}</strong></p>}
        {votingOpen && jam?.votingEndsAt && (
          <p className="mt-2 rounded-md bg-brand/10 px-3 py-2 text-sm">
            Halkın favorisi oylaması açık — {formatDateTime(jam.votingEndsAt)} tarihine kadar. Bir oyun sayfasından üniversite e-postanızla oy verebilirsiniz (etkinlik başına bir oy).
          </p>
        )}
      </div>

      {results && (
        <section aria-labelledby="sonuclar" className="space-y-4">
          <h2 id="sonuclar" className="text-2xl font-semibold">Sonuçlar</h2>
          <p className="text-sm text-muted">Açıklanma: {formatDateTime(results.publishedAt)}</p>
          <div className="grid gap-4 md:grid-cols-2">
            {results.categories.map((c) => (
              <div key={c.id} className="rounded-xl border border-border bg-surface p-4">
                <h3 className="font-semibold">{c.name} <span className="text-xs font-normal text-muted">{AWARD_KIND_LABELS[c.kind]}</span></h3>
                <ol className="mt-2 space-y-1 text-sm">
                  {c.results.filter((r) => r.rank <= c.winners).map((r) => (
                    <li key={`${c.id}-${r.game.slug}`}>
                      <span className="font-semibold">{r.rank}.</span>{" "}
                      {r.game.publishedAt ? <Link href={`/oyun/${r.game.slug}`} className="underline">{r.game.title}</Link> : r.game.title}
                      <span className="text-muted"> — {r.game.team.name} · {c.kind === "PUBLIC_FAVORITE" ? `${r.score} oy` : `${r.score.toFixed(2)} puan`}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="galeri" className="space-y-4">
        <h2 id="galeri" className="text-2xl font-semibold">Galeri</h2>
        {games.length === 0 ? (
          <p className="text-muted">Henüz yayınlanmış oyun yok.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((g) => (
              <li key={g.id} className="overflow-hidden rounded-xl border border-border bg-surface">
                <Link href={`/oyun/${g.slug}`} className="block hover:opacity-90">
                  {g.coverFileId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/dosya/${g.coverFileId}`} alt="" className="aspect-video w-full object-cover" />
                  ) : (
                    <div className="flex aspect-video items-center justify-center bg-brand/10 text-2xl font-semibold text-brand">{g.title}</div>
                  )}
                  <div className="p-3">
                    <p className="font-semibold">{g.title}</p>
                    <p className="text-sm text-muted">{g.team.name}{g.genre && ` · ${g.genre}`}{votes && ` · ${votes.get(g.id) ?? 0} oy`}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
