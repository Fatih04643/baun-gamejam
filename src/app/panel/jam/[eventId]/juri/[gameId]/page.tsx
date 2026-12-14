import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getGameForStaff, getPlayTokenForStaff } from "@/server/modules/jam/games.service";
import { getMyEvaluation } from "@/server/modules/jam/jury.service";
import { formatDateTime } from "@/lib/format";
import { saveEvaluationAction } from "../../../actions";
import { cardClass } from "../../../labels";
import { GamePlayer } from "../../../game-player";
import { EvaluationForm } from "./evaluation-form";

export const metadata: Metadata = { title: "Oyun değerlendirme" };

export default async function JuryGamePage({ params }: { params: Promise<{ eventId: string; gameId: string }> }) {
  const { eventId, gameId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  // Değerlendirme yalnızca oturumdaki jürinin kendi kaydıdır; başka jürinin puanı bu sayfada hiç yüklenmez.
  const evaluation = await orNotFound(getMyEvaluation(actor, eventId, gameId));
  const { game } = await orNotFound(getGameForStaff(actor, eventId, gameId));
  const version = game.versions.find((v) => v.id === evaluation.versionId) ?? null;
  const token = version?.isHtml5 ? await getPlayTokenForStaff(actor, eventId, version.id) : null;
  const locked = evaluation.evaluation?.status === "SUBMITTED" || !evaluation.open;
  const scores = Object.fromEntries((evaluation.evaluation?.scores ?? []).map((s) => [s.criterionId, s.score]));

  return (
    <div className="space-y-6">
      <Link href={`/panel/jam/${eventId}/juri`} className="text-sm text-muted hover:text-brand">← Oyun listesi</Link>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold">{game.title}</h2>
            <p className="text-sm text-muted">{game.team.name}{game.genre && ` · ${game.genre}`}{game.engine && ` · ${game.engine}`}</p>
          </div>
          {token ? (
            <GamePlayer token={token} title={game.title} />
          ) : (
            <p className={`${cardClass} text-sm`}>
              {version ? "Bu sürüm tarayıcıda oynatılamıyor; indirme bağlantısını kullanın." : "Değerlendirilecek sürüm yok."}
            </p>
          )}
          {version && (
            <div className={`${cardClass} space-y-1 text-sm`}>
              <p>Değerlendirilen sürüm: <strong>{version.number}</strong> · {formatDateTime(version.createdAt)}</p>
              <p className="flex flex-wrap gap-3">
                {version.buildFileId && <a href={`/api/dosya/${version.buildFileId}`} className="text-brand underline">Arşivi indir</a>}
                {version.downloadUrl && <a href={version.downloadUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">İndirme bağlantısı</a>}
                {version.sourceUrl && <a href={version.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">Kaynak kodu</a>}
              </p>
            </div>
          )}
          {game.description && <p className="whitespace-pre-line text-sm">{game.description}</p>}
          {game.instructions && (
            <div className="text-sm">
              <p className="font-medium">Nasıl oynanır?</p>
              <p className="whitespace-pre-line">{game.instructions}</p>
            </div>
          )}
        </div>
        <section className={`${cardClass} h-fit space-y-3`} aria-labelledby="puan">
          <h2 id="puan" className="text-lg font-semibold">Değerlendirmeniz</h2>
          {evaluation.evaluation?.status === "SUBMITTED" && (
            <p className="text-sm text-brand">Gönderildi{evaluation.evaluation.submittedAt && `: ${formatDateTime(evaluation.evaluation.submittedAt)}`}. Değişiklik için organizatöre başvurun.</p>
          )}
          {!evaluation.open && evaluation.evaluation?.status !== "SUBMITTED" && <p className="text-sm text-muted">Değerlendirme şu an kapalı.</p>}
          <EvaluationForm
            action={saveEvaluationAction}
            eventId={eventId}
            gameId={game.id}
            criteria={evaluation.criteria}
            scores={scores}
            feedback={evaluation.evaluation?.feedback ?? ""}
            locked={locked}
          />
        </section>
      </div>
    </div>
  );
}
