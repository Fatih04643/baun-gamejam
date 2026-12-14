import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getJamView } from "@/server/modules/jam/jam.service";
import { listTeamNames } from "@/server/modules/jam/teams.service";
import { formatDateTime } from "@/lib/format";
import { Countdown } from "../countdown";
import { cardClass, JAM_STATE_LABELS } from "../labels";

export const metadata: Metadata = { title: "Game Jam" };

export default async function JamHomePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const [jam, teams] = await Promise.all([orNotFound(getJamView(actor, eventId)), orNotFound(listTeamNames(actor, eventId))]);

  if (!jam) {
    return <p className={cardClass}>Game Jam takvimi henüz açıklanmadı.</p>;
  }
  const now = jam.now.toISOString();
  const target = jam.state === "UPCOMING" ? jam.startsAt : jam.endsAt;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Countdown target={target.toISOString()} serverNow={now} label={jam.state === "UPCOMING" ? "Başlamasına kalan" : "Teslime kalan süre"} />
        <div className={cardClass}>
          <p className="text-sm text-muted">Durum</p>
          <p className="text-xl font-semibold">{JAM_STATE_LABELS[jam.state]}</p>
          <p className="text-sm text-muted">{formatDateTime(jam.startsAt)} – {formatDateTime(jam.endsAt)}</p>
        </div>
        <div className={cardClass}>
          <p className="text-sm text-muted">Oylama</p>
          {jam.votingStartsAt && jam.votingEndsAt ? (
            <p className="text-sm">{formatDateTime(jam.votingStartsAt)} – {formatDateTime(jam.votingEndsAt)}</p>
          ) : (
            <p className="text-sm">Halk oylaması planlanmadı.</p>
          )}
          {jam.resultsPublishedAt ? <p className="text-sm text-brand">Sonuçlar açıklandı.</p> : jam.resultsPublishAt && <p className="text-sm text-muted">Sonuçlar: {formatDateTime(jam.resultsPublishAt)}</p>}
        </div>
      </div>

      <section className={`${cardClass} space-y-2`} aria-labelledby="tema">
        <h2 id="tema" className="text-lg font-semibold">Tema</h2>
        {jam.theme ? (
          <>
            {!jam.themeRevealed && (
              <p className="rounded-md bg-amber-500/15 px-3 py-1 text-sm text-amber-700 dark:text-amber-300">
                Organizatör ön izlemesi — katılımcılar temayı {formatDateTime(jam.themeRevealAt)} itibarıyla görecek.
              </p>
            )}
            <p className="text-2xl font-semibold text-brand">{jam.theme.title}</p>
            {jam.theme.description && <p className="whitespace-pre-line text-sm">{jam.theme.description}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">Tema {formatDateTime(jam.themeRevealAt)} tarihinde açıklanacak.</p>
        )}
      </section>

      <section className={`${cardClass} space-y-2`} aria-labelledby="kurallar">
        <h2 id="kurallar" className="text-lg font-semibold">Kurallar</h2>
        <p className="whitespace-pre-line text-sm">{jam.rules || "Kurallar henüz yayınlanmadı."}</p>
      </section>

      {jam.extensions.length > 0 && (
        <section className={`${cardClass} space-y-2`} aria-labelledby="uzatma">
          <h2 id="uzatma" className="text-lg font-semibold">Süre uzatmaları</h2>
          <ul className="space-y-1 text-sm">
            {jam.extensions.map((e) => (
              <li key={e.createdAt.toISOString()}>
                {formatDateTime(e.fromEndsAt)} → <strong>{formatDateTime(e.toEndsAt)}</strong> — {e.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2" aria-labelledby="takimlar">
        <h2 id="takimlar" className="text-lg font-semibold">Takımlar</h2>
        {teams.length === 0 ? (
          <p className="text-sm text-muted">Takımlar henüz oluşturulmadı.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {teams.map((t) => (
              <li key={t.id} className={`${cardClass} flex items-center gap-3`}>
                {t.logoFileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/dosya/${t.logoFileId}`} alt="" className="h-10 w-10 rounded-md object-cover" />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-brand/15 font-semibold text-brand">{t.number}</span>
                )}
                <span>
                  <span className="block font-medium">{t.name}</span>
                  <span className="text-xs text-muted">{t._count.members} üye</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Takım çalışma alanları yalnızca takım üyelerine açıktır.</p>
      </section>
    </div>
  );
}
