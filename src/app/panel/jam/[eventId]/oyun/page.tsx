import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getMyGame, getPlayTokenForStaff } from "@/server/modules/jam/games.service";
import { getTeamFeedback } from "@/server/modules/jam/jury.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { createVersionAction, deleteScreenshotAction, finalizeVersionAction, saveGameInfoAction, uploadGameImageAction } from "../../actions";
import { cardClass, inputClass } from "../../labels";
import { GamePlayer } from "../../game-player";

export const metadata: Metadata = { title: "Oyunumuz" };

export default async function MyGamePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const { game, jam, members, open, judgedVersionId } = await orNotFound(getMyGame(actor, eventId));
  const feedback = await orNotFound(getTeamFeedback(actor, eventId));
  const judged = game?.versions.find((v) => v.id === judgedVersionId) ?? null;
  const previewVersion = judged ?? game?.versions[0] ?? null;
  const playToken = previewVersion?.isHtml5 ? await getPlayTokenForStaff(actor, eventId, previewVersion.id) : null;
  const credit = (userId: string) => game?.credits.find((c) => c.user.id === userId)?.role ?? "";

  return (
    <div className="space-y-6">
      <div className={`${cardClass} text-sm`}>
        {!jam ? (
          <p>Game Jam takvimi henüz tanımlanmadı.</p>
        ) : open ? (
          <p>Teslim açık · Son tarih <strong>{formatDateTime(jam.endsAt)}</strong>. Her yükleme yeni bir sürüm oluşturur; jüriye sunulacak sürümü “kesinleştir” ile seçebilirsiniz. Seçmezseniz son tarihten önceki en son sürüm değerlendirilir.</p>
        ) : new Date() < jam.startsAt ? (
          <p>Teslim {formatDateTime(jam.startsAt)} tarihinde açılacak.</p>
        ) : (
          <p className="text-danger">Teslim süresi doldu ({formatDateTime(jam.endsAt)}). Oyun ve sürümler artık değiştirilemez.</p>
        )}
        {game?.publishedAt && (
          <p className="mt-1 text-brand">Oyununuz yayında: <Link href={`/oyun/${game.slug}`} className="underline">kalıcı oyun sayfası</Link></p>
        )}
      </div>

      {feedback && feedback.length > 0 && (
        <section className={`${cardClass} space-y-2`} aria-labelledby="geribildirim">
          <h2 id="geribildirim" className="text-lg font-semibold">Jüri geri bildirimleri</h2>
          <ul className="space-y-2 text-sm">
            {feedback.map((f, i) => <li key={i} className="whitespace-pre-line border-l-2 border-brand pl-3">{f.feedback}</li>)}
          </ul>
        </section>
      )}

      {playToken && previewVersion && (
        <section className="space-y-2" aria-labelledby="onizleme">
          <h2 id="onizleme" className="text-lg font-semibold">Ön izleme — Sürüm {previewVersion.number}</h2>
          <GamePlayer token={playToken} title={game!.title} />
        </section>
      )}

      <section className={`${cardClass} space-y-3`} aria-labelledby="bilgi">
        <h2 id="bilgi" className="text-lg font-semibold">Oyun bilgileri</h2>
        <ActionForm action={saveGameInfoAction} hidden={{ eventId }} submitLabel={game ? "Bilgileri güncelle" : "Oyunu oluştur"} successText="Kaydedildi.">
          <fieldset disabled={!open} className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm md:col-span-2">Oyun adı<input name="title" defaultValue={game?.title ?? ""} required maxLength={120} className={inputClass} /></label>
            <label className="block text-sm md:col-span-2">Açıklama<textarea name="description" defaultValue={game?.description ?? ""} rows={4} maxLength={5000} className={inputClass} /></label>
            <label className="block text-sm">Tür<input name="genre" defaultValue={game?.genre ?? ""} maxLength={60} placeholder="ör. Platform" className={inputClass} /></label>
            <label className="block text-sm">Oyun motoru<input name="engine" defaultValue={game?.engine ?? ""} maxLength={60} placeholder="ör. Godot 4" className={inputClass} /></label>
            <label className="block text-sm md:col-span-2">Teknolojiler (virgülle)<input name="technologies" defaultValue={game?.technologies.join(", ") ?? ""} maxLength={300} placeholder="GDScript, Aseprite" className={inputClass} /></label>
            <label className="block text-sm md:col-span-2">Oynanış talimatları<textarea name="instructions" defaultValue={game?.instructions ?? ""} rows={3} maxLength={5000} className={inputClass} /></label>
            <label className="block text-sm md:col-span-2">Tanıtım videosu bağlantısı<input name="videoUrl" type="url" defaultValue={game?.videoUrl ?? ""} placeholder="https://" className={inputClass} /></label>
            <div className="space-y-2 md:col-span-2">
              <p className="text-sm font-medium">Takım üyeleri ve oyundaki görevleri</p>
              {members.map((m) => (
                <label key={m.userId} className="flex items-center gap-2 text-sm">
                  <span className="w-40 shrink-0">{m.user.fullName}</span>
                  <input type="hidden" name="creditUser" value={m.userId} />
                  <input name="creditRole" defaultValue={credit(m.userId) || m.roleTitle || ""} maxLength={100} placeholder="ör. Seviye tasarımı" className={inputClass} />
                </label>
              ))}
            </div>
          </fieldset>
        </ActionForm>
      </section>

      {game && (
        <section className={`${cardClass} space-y-3`} aria-labelledby="gorseller">
          <h2 id="gorseller" className="text-lg font-semibold">Kapak ve ekran görüntüleri</h2>
          <div className="flex flex-wrap gap-3">
            {game.coverFileId && (
              <figure className="space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/dosya/${game.coverFileId}`} alt="Kapak" className="h-28 rounded-md border border-border object-cover" />
                <figcaption className="text-xs text-muted">Kapak</figcaption>
              </figure>
            )}
            {game.screenshots.map((s) => (
              <figure key={s.id} className="space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/dosya/${s.fileId}`} alt="Ekran görüntüsü" className="h-28 rounded-md border border-border object-cover" />
                {open && <ActionForm action={deleteScreenshotAction} hidden={{ eventId, screenshotId: s.id }} submitLabel="Kaldır" variant="danger" className="space-y-0" />}
              </figure>
            ))}
          </div>
          {open && (
            <ActionForm action={uploadGameImageAction} hidden={{ eventId }} submitLabel="Yükle" successText="Yüklendi." className="flex flex-wrap items-end gap-3 space-y-0">
              <label className="text-sm">Tür
                <select name="kind" className={inputClass}>
                  <option value="cover">Kapak görseli</option>
                  <option value="screenshot">Ekran görüntüsü</option>
                </select>
              </label>
              <label className="text-sm">Görsel (PNG/JPEG/WEBP)<input type="file" name="image" accept="image/png,image/jpeg,image/webp" required className="block text-sm" /></label>
            </ActionForm>
          )}
        </section>
      )}

      {game && (
        <section className={`${cardClass} space-y-3`} aria-labelledby="surumler">
          <h2 id="surumler" className="text-lg font-semibold">Sürümler</h2>
          {open && (
            <details className="rounded-lg border border-dashed border-border p-3">
              <summary className="cursor-pointer text-sm font-medium text-brand">Yeni sürüm yükle</summary>
              <ActionForm action={createVersionAction} hidden={{ eventId }} submitLabel="Sürümü gönder" pendingLabel="Yükleniyor…" successText="Yeni sürüm kaydedildi." className="mt-3">
                <label className="block text-sm">
                  Oyun dosyası (ZIP)
                  <input type="file" name="build" accept=".zip,application/zip" className="block text-sm" />
                  <span className="text-xs text-muted">HTML5 oyunlar için kök dizinde index.html olmalı; tarayıcıda izole ortamda oynatılır. Diğer oyunlar indirilebilir dosya olarak saklanır.</span>
                </label>
                <label className="block text-sm">Harici indirme bağlantısı (isteğe bağlı)<input name="downloadUrl" type="url" placeholder="https://…" className={inputClass} /></label>
                <label className="block text-sm">Kaynak kodu / GitHub<input name="sourceUrl" type="url" placeholder="https://github.com/…" className={inputClass} /></label>
                <label className="block text-sm">Sürüm notları<textarea name="notes" rows={2} maxLength={2000} className={inputClass} /></label>
              </ActionForm>
            </details>
          )}
          <ol className="space-y-2">
            {game.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-2 text-sm">
                <div>
                  <p className="font-medium">
                    Sürüm {v.number}
                    {v.id === game.finalVersionId && <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-xs text-brand">Kesinleşti</span>}
                    {v.id === judgedVersionId && v.id !== game.finalVersionId && <span className="ml-2 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs text-sky-700 dark:text-sky-300">Değerlendirilecek</span>}
                    {v.isHtml5 && <span className="ml-2 text-xs text-muted">HTML5 · {v._count.files} dosya</span>}
                  </p>
                  <p className="text-xs text-muted">{v.createdBy?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(v.createdAt)}</p>
                  {v.notes && <p className="whitespace-pre-line">{v.notes}</p>}
                  <p className="flex flex-wrap gap-3 text-xs">
                    {v.buildFileId && <a href={`/api/dosya/${v.buildFileId}`} className="text-brand underline">Arşivi indir</a>}
                    {v.downloadUrl && <a href={v.downloadUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">İndirme bağlantısı</a>}
                    {v.sourceUrl && <a href={v.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">Kaynak kodu</a>}
                  </p>
                </div>
                {open && v.id !== game.finalVersionId && (
                  <ActionForm action={finalizeVersionAction} hidden={{ eventId, versionId: v.id }} submitLabel="Jüriye sunulacak sürüm yap" variant="secondary" confirmText={`Sürüm ${v.number} jüriye sunulacak sürüm olarak işaretlensin mi?`} className="space-y-0" />
                )}
              </li>
            ))}
            {game.versions.length === 0 && <li className="text-sm text-muted">Henüz sürüm yüklenmedi.</li>}
          </ol>
        </section>
      )}
    </div>
  );
}
