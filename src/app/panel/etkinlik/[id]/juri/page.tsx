import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getJuryConfig, getJuryProgress, getResultsPreview } from "@/server/modules/jam/jury.service";
import { getVoteCounts } from "@/server/modules/jam/voting.service";
import { ActionForm } from "@/components/action-form";
import { publishResultsAction, reopenEvaluationAction, saveCategoriesAction, saveCriteriaAction } from "@/app/panel/jam/actions";
import { AWARD_KIND_LABELS, cardClass } from "@/app/panel/jam/labels";

export const metadata: Metadata = { title: "Jüri ve sonuçlar" };

const cell = "rounded-md border border-border bg-surface px-2 py-1 text-sm";

export default async function JuryManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const config = await orNotFound(getJuryConfig(actor, id));
  const [progress, preview, votes] = await Promise.all([getJuryProgress(actor, id), getResultsPreview(actor, id), getVoteCounts(actor, id)]);
  const criteriaRows = [...config.criteria, ...Array.from({ length: config.criteriaLocked ? 0 : 2 }, () => null)];
  const categoryRows = [...config.categories, ...Array.from({ length: config.resultsPublished ? 0 : 2 }, () => null)];
  const weightSum = config.criteria.reduce((a, c) => a + c.weight, 0);

  return (
    <div className="space-y-6">
      <section className={`${cardClass} space-y-3`} aria-labelledby="kriter">
        <h2 id="kriter" className="text-lg font-semibold">Değerlendirme kriterleri</h2>
        <p className="text-sm text-muted">
          Ağırlıklar tam sayı olmalı ve toplamı 100 etmeli (şu an: {weightSum}). Nihai puan = kriterlerin aralığa göre normalize edilmiş ağırlıklı ortalaması (0–100).
          {config.criteriaLocked && " Değerlendirme başladığı için kriterler kilitli."}
        </p>
        <ActionForm action={saveCriteriaAction} hidden={{ eventId: id }} submitLabel="Kriterleri kaydet" successText="Kaydedildi.">
          <fieldset disabled={config.criteriaLocked} className="space-y-2">
            <div className="hidden grid-cols-[1fr_1.5fr_2fr_5rem_5rem_5rem] gap-2 text-xs text-muted md:grid">
              <span>Anahtar</span><span>Ad</span><span>Açıklama</span><span>En az</span><span>En çok</span><span>Ağırlık %</span>
            </div>
            {criteriaRows.map((c, i) => (
              <div key={c?.id ?? `yeni-${i}`} className="grid gap-2 md:grid-cols-[1fr_1.5fr_2fr_5rem_5rem_5rem]">
                <input name="key" defaultValue={c?.key ?? ""} placeholder="eglence" aria-label="Anahtar" className={cell} />
                <input name="name" defaultValue={c?.name ?? ""} placeholder="Eğlence" aria-label="Ad" className={cell} />
                <input name="description" defaultValue={c?.description ?? ""} aria-label="Açıklama" className={cell} />
                <input name="minScore" type="number" defaultValue={c?.minScore ?? 0} aria-label="En az" className={cell} />
                <input name="maxScore" type="number" defaultValue={c?.maxScore ?? 10} aria-label="En çok" className={cell} />
                <input name="weight" type="number" defaultValue={c?.weight ?? ""} aria-label="Ağırlık" className={cell} />
              </div>
            ))}
          </fieldset>
        </ActionForm>
      </section>

      <section className={`${cardClass} space-y-3`} aria-labelledby="odul">
        <h2 id="odul" className="text-lg font-semibold">Ödül kategorileri</h2>
        <p className="text-sm text-muted">
          Eşitlik bozma sırası — genel: en yüksek ağırlıklı kriterden başlayarak kriter puanları, sonra halk oyu, sonra daha erken kesin teslim.
          Kriter ödülü: genel puan, sonra teslim zamanı. Halkın favorisi: onaylı oy sayısı, sonra genel puan.
        </p>
        <ActionForm action={saveCategoriesAction} hidden={{ eventId: id }} submitLabel="Kategorileri kaydet" successText="Kaydedildi.">
          <fieldset disabled={config.resultsPublished} className="space-y-2">
            {categoryRows.map((c, i) => (
              <div key={c?.id ?? `yeni-${i}`} className="grid gap-2 md:grid-cols-[2fr_1.2fr_1.2fr_6rem]">
                <input name="catName" defaultValue={c?.name ?? ""} placeholder="Kategori adı" aria-label="Kategori adı" className={cell} />
                <select name="catKind" defaultValue={c?.kind ?? "OVERALL"} aria-label="Tür" className={cell}>
                  {Object.entries(AWARD_KIND_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <select name="catCriterion" defaultValue={c?.criterion?.key ?? ""} aria-label="Kriter (kriter ödülü için)" className={cell}>
                  <option value="">— kriter —</option>
                  {config.criteria.map((k) => <option key={k.id} value={k.key}>{k.name}</option>)}
                </select>
                <input name="catWinners" type="number" min={1} max={10} defaultValue={c?.winners ?? 3} aria-label="Ödül alacak sayısı" className={cell} />
              </div>
            ))}
          </fieldset>
        </ActionForm>
      </section>

      <section className="space-y-2" aria-labelledby="ilerleme">
        <h2 id="ilerleme" className="text-lg font-semibold">Değerlendirme takibi <span className="text-sm font-normal text-muted">· eksik: {progress.missing}</span></h2>
        {progress.jury.length === 0 ? (
          <p className="text-sm text-muted">Jüri atanmadı. <Link href={`/panel/etkinlik/${id}/uyeler`} className="underline">Üyeler</Link> sekmesinden jüri rolü verin.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="px-3 py-2">Oyun</th>
                  {progress.jury.map((j) => <th key={j.id} className="px-3 py-2">{j.fullName}</th>)}
                </tr>
              </thead>
              <tbody>
                {progress.rows.map((r) => (
                  <tr key={r.game.id} className="border-t border-border align-top">
                    <td className="px-3 py-2">{r.game.title}<span className="block text-xs text-muted">{r.game.team.name}</span></td>
                    {r.cells.map((c) => (
                      <td key={c.juryId} className="px-3 py-2">
                        {c.status === "SUBMITTED" ? (
                          <details>
                            <summary className="cursor-pointer text-brand">Gönderildi</summary>
                            {!config.resultsPublished && c.evaluationId && (
                              <ActionForm action={reopenEvaluationAction} hidden={{ eventId: id, evaluationId: c.evaluationId }} submitLabel="Yeniden aç" variant="danger" className="mt-1">
                                <input name="reason" required minLength={10} placeholder="Gerekçe" aria-label="Gerekçe" className={cell} />
                              </ActionForm>
                            )}
                          </details>
                        ) : (
                          <span className={c.status === "DRAFT" ? "text-amber-600" : "text-danger"}>{c.status === "DRAFT" ? "Taslak" : "Eksik"}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={`${cardClass} space-y-3`} aria-labelledby="sonuc">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sonuc" className="text-lg font-semibold">{config.resultsPublished ? "Açıklanan sonuçlar (canlı hesap)" : "Sonuç ön izlemesi (gizli)"}</h2>
          {!config.resultsPublished && (
            <ActionForm action={publishResultsAction} hidden={{ eventId: id }} submitLabel="Sonuçları açıkla" confirmText={progress.missing ? `${progress.missing} değerlendirme eksik. Yine de sonuçlar dondurulup açıklansın mı? Bu işlem geri alınamaz.` : "Sonuçlar dondurulup herkese açıklansın mı? Bu işlem geri alınamaz."} className="space-y-0" />
          )}
        </div>
        {preview.map((cat) => (
          <div key={cat.id} className="space-y-1">
            <h3 className="font-medium">{cat.name} <span className="text-xs text-muted">({AWARD_KIND_LABELS[cat.kind]}, ilk {cat.winners})</span></h3>
            <ol className="space-y-0.5 text-sm">
              {cat.ranking.map((r) => (
                <li key={r.gameId} className={r.rank <= cat.winners ? "font-medium" : "text-muted"}>
                  {r.rank}. {r.title} <span className="text-xs">({r.teamName}) — {cat.kind === "PUBLIC_FAVORITE" ? `${r.score} oy` : r.score.toFixed(2)}</span>
                  {cat.kind !== "PUBLIC_FAVORITE" && votes && <span className="text-xs text-muted"> · {votes.get(r.gameId) ?? 0} halk oyu</span>}
                </li>
              ))}
              {cat.ranking.length === 0 && <li className="text-muted">Değerlendirilmiş oyun yok.</li>}
            </ol>
          </div>
        ))}
        {preview.length === 0 && <p className="text-sm text-muted">Ödül kategorisi tanımlanmadı.</p>}
      </section>
    </div>
  );
}
