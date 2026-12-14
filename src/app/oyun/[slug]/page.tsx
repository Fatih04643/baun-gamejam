import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicGame } from "@/server/modules/jam/games.service";
import { getPublicJam } from "@/server/modules/jam/jam.service";
import { ActionForm } from "@/components/action-form";
import { requestVoteAction } from "@/app/panel/jam/actions";
import { GamePlayer } from "@/app/panel/jam/game-player";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = await getPublicGame((await params).slug);
  return { title: game?.title ?? "Oyun bulunamadı" };
}

/** Kalıcı oyun sayfası — yalnızca organizatörün yayınladığı oyunlar. */
export default async function PublicGamePage({ params }: Props) {
  const game = await getPublicGame((await params).slug);
  if (!game) notFound();
  const jam = await getPublicJam(game.event.id);
  const now = new Date();
  const votingOpen = !!jam?.votingStartsAt && !!jam.votingEndsAt && now >= jam.votingStartsAt && now <= jam.votingEndsAt;

  return (
    <article className="space-y-8">
      <header className="space-y-2">
        <Link href={`/etkinlik/${game.event.slug}/oyunlar`} className="text-sm text-muted hover:text-brand">← {game.event.name} oyunları</Link>
        <div className="flex flex-wrap items-center gap-4">
          {game.team.logoFileId && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/dosya/${game.team.logoFileId}`} alt={`${game.team.name} logosu`} className="h-14 w-14 rounded-lg object-cover" />
          )}
          <div>
            <h1 className="text-3xl font-bold">{game.title}</h1>
            <p className="text-muted">{game.team.name}{game.genre && ` · ${game.genre}`}{game.engine && ` · ${game.engine}`}</p>
          </div>
        </div>
        {game.awards.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {game.awards.filter((a) => a.rank <= 3).map((a) => (
              <li key={a.category.name} className="rounded-full bg-brand/15 px-3 py-1 text-sm text-brand">🏆 {a.category.name} — {a.rank}.</li>
            ))}
          </ul>
        )}
      </header>

      {game.playToken ? (
        <GamePlayer token={game.playToken} title={game.title} />
      ) : (
        game.coverFileId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/dosya/${game.coverFileId}`} alt="Kapak görseli" className="w-full rounded-xl border border-border object-cover" />
        )
      )}

      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          {game.description && <p className="whitespace-pre-line">{game.description}</p>}
          {game.instructions && (
            <section aria-labelledby="nasil" className="space-y-1">
              <h2 id="nasil" className="text-xl font-semibold">Nasıl oynanır?</h2>
              <p className="whitespace-pre-line">{game.instructions}</p>
            </section>
          )}
          {game.screenshots.length > 0 && (
            <section aria-labelledby="gorseller" className="space-y-2">
              <h2 id="gorseller" className="text-xl font-semibold">Ekran görüntüleri</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {game.screenshots.map((s) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={s.id} src={`/api/dosya/${s.fileId}`} alt={`${game.title} ekran görüntüsü`} className="rounded-lg border border-border" />
                ))}
              </div>
            </section>
          )}
        </div>
        <aside className="space-y-4">
          <div className="space-y-2 rounded-xl border border-border bg-surface p-4 text-sm">
            {game.technologies.length > 0 && <p><span className="text-muted">Teknolojiler:</span> {game.technologies.join(", ")}</p>}
            {game.version && <p><span className="text-muted">Sürüm:</span> {game.version.number} · {formatDateTime(game.version.createdAt)}</p>}
            <p className="flex flex-col gap-1">
              {game.version?.buildFileId && <a href={`/api/dosya/${game.version.buildFileId}`} className="text-brand underline">Oyunu indir (ZIP)</a>}
              {game.version?.downloadUrl && <a href={game.version.downloadUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">İndirme bağlantısı ↗</a>}
              {game.version?.sourceUrl && <a href={game.version.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">Kaynak kodu ↗</a>}
              {game.videoUrl && <a href={game.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">Tanıtım videosu ↗</a>}
            </p>
          </div>
          <div className="space-y-1 rounded-xl border border-border bg-surface p-4 text-sm">
            <p className="font-medium">Ekip</p>
            <ul>{game.credits.map((c) => <li key={c.user.id}>{c.user.fullName} <span className="text-muted">— {c.role}</span></li>)}</ul>
          </div>
          {votingOpen && (
            <ActionForm action={requestVoteAction} hidden={{ gameId: game.id }} submitLabel="Oy ver" successText="Onay bağlantısı e-postanıza gönderildi." className="rounded-xl border border-brand bg-surface p-4">
              <p className="font-medium">Halkın favorisi</p>
              <label className="block text-sm">
                Üniversite e-postanız
                <input type="email" name="email" required autoComplete="email" className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" />
              </label>
              <p className="text-xs text-muted">Oyunuz e-postadaki bağlantıyla onaylanınca sayılır. Etkinlik başına bir oy.</p>
            </ActionForm>
          )}
        </aside>
      </div>
    </article>
  );
}
