import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getJamMonitor, getJamView } from "@/server/modules/jam/jam.service";
import { formatDateTime, toIstanbulLocalInput } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { extendDeadlineAction, saveJamAction, setGamePublishedAction } from "@/app/panel/jam/actions";
import { cardClass, inputClass, JAM_STATE_LABELS } from "@/app/panel/jam/labels";

export const metadata: Metadata = { title: "Game Jam yönetimi" };

export default async function JamManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const monitor = await orNotFound(getJamMonitor(actor, id));
  const jam = await orNotFound(getJamView(actor, id));
  const local = (d: Date | null | undefined) => (d ? toIstanbulLocalInput(d) : "");
  const started = !!jam && jam.state !== "UPCOMING";

  return (
    <div className="space-y-6">
      {jam && (
        <div className={`${cardClass} flex flex-wrap items-center justify-between gap-2 text-sm`}>
          <p>
            Durum: <strong>{JAM_STATE_LABELS[jam.state]}</strong> · Tema {jam.themeRevealed ? "açıklandı" : `${formatDateTime(jam.themeRevealAt)} tarihinde açıklanacak`}
            {jam.themeAnnouncedAt && " · katılımcılara e-posta gönderildi"}
          </p>
          <Link href={`/panel/jam/${id}`} className="text-brand underline">Katılımcı görünümü</Link>
        </div>
      )}

      <details className={cardClass} open={!jam}>
        <summary className="cursor-pointer text-lg font-semibold">Takvim, tema ve kurallar</summary>
        <ActionForm action={saveJamAction} hidden={{ eventId: id }} submitLabel="Kaydet" successText="Kaydedildi." className="mt-3">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="block text-sm">Tema açıklanma zamanı<input type="datetime-local" name="themeRevealAt" required defaultValue={local(jam?.themeRevealAt)} disabled={!!jam?.themeRevealed} className={inputClass} /></label>
            <label className="block text-sm">Başlangıç<input type="datetime-local" name="startsAt" required defaultValue={local(jam?.startsAt)} disabled={started} className={inputClass} /></label>
            <label className="block text-sm">Teslim son tarihi<input type="datetime-local" name="endsAt" required defaultValue={local(jam?.endsAt)} disabled={started} className={inputClass} /></label>
            <label className="block text-sm">Halk oylaması başlangıcı<input type="datetime-local" name="votingStartsAt" defaultValue={local(jam?.votingStartsAt)} className={inputClass} /></label>
            <label className="block text-sm">Halk oylaması bitişi<input type="datetime-local" name="votingEndsAt" defaultValue={local(jam?.votingEndsAt)} className={inputClass} /></label>
            <label className="block text-sm">Sonuçların otomatik açıklanması<input type="datetime-local" name="resultsPublishAt" defaultValue={local(jam?.resultsPublishAt)} className={inputClass} /></label>
          </div>
          {/* Devre dışı alanlar gönderilmez; mevcut değerler gizli alanla korunur (sunucu yine de değişikliği reddeder). */}
          {jam?.themeRevealed && <input type="hidden" name="themeRevealAt" value={local(jam.themeRevealAt)} />}
          {started && jam && (
            <>
              <input type="hidden" name="startsAt" value={local(jam.startsAt)} />
              <input type="hidden" name="endsAt" value={local(jam.endsAt)} />
            </>
          )}
          <label className="block text-sm">Tema başlığı (açıklanana kadar yalnızca organizatörler görür)<input name="themeTitle" required maxLength={150} defaultValue={jam?.theme?.title ?? ""} className={inputClass} /></label>
          <label className="block text-sm">Tema açıklaması<textarea name="themeDescription" rows={2} maxLength={4000} defaultValue={jam?.theme?.description ?? ""} className={inputClass} /></label>
          <label className="block text-sm">Kurallar<textarea name="rules" rows={6} maxLength={10000} defaultValue={jam?.rules ?? ""} className={inputClass} /></label>
        </ActionForm>
      </details>

      {jam && !jam.resultsPublishedAt && (
        <ActionForm action={extendDeadlineAction} hidden={{ eventId: id }} submitLabel="Süreyi uzat" confirmText="Teslim süresi uzatılsın ve katılımcılara bildirilsin mi?" successText="Süre uzatıldı." className={`${cardClass} grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end`}>
          <label className="block text-sm">Yeni son tarih<input type="datetime-local" name="endsAt" required className={inputClass} /></label>
          <label className="block text-sm">Gerekçe<input name="reason" required minLength={5} maxLength={500} className={inputClass} /></label>
        </ActionForm>
      )}

      <section className="space-y-2" aria-labelledby="izleme">
        <h2 id="izleme" className="text-lg font-semibold">Takım izleme</h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="px-3 py-2">Takım</th>
                <th className="px-3 py-2">Görev</th>
                <th className="px-3 py-2">Devlog</th>
                <th className="px-3 py-2">Açık destek</th>
                <th className="px-3 py-2">Oyun</th>
                <th className="px-3 py-2">Yayın</th>
              </tr>
            </thead>
            <tbody>
              {monitor.map((t) => (
                <tr key={t.id} className="border-t border-border align-top">
                  <td className="px-3 py-2">
                    <Link href={`/panel/jam/${id}/takim?ekip=${t.id}`} className="font-medium underline">{t.name}</Link>
                    <span className="block text-xs text-muted">{t.members} üye{t.repoUrl && " · repo ✓"}</span>
                  </td>
                  <td className="px-3 py-2">{t.tasksDone}/{t.tasksTotal}</td>
                  <td className="px-3 py-2">{t.devlogs}{t.lastDevlogAt && <span className="block text-xs text-muted">son: {formatDateTime(t.lastDevlogAt)}</span>}</td>
                  <td className={`px-3 py-2 ${t.openSupport ? "text-danger" : ""}`}>{t.openSupport}</td>
                  <td className="px-3 py-2">
                    {t.game ? (
                      <>
                        {t.game.title}
                        <span className="block text-xs text-muted">
                          {t.game.latest ? `v${t.game.latest.number} · ${formatDateTime(t.game.latest.createdAt)}` : "sürüm yok"}
                          {t.game.finalVersionId && " · kesinleşti"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t.game && (
                      t.game.publishedAt ? (
                        <div className="space-y-1">
                          <Link href={`/oyun/${t.game.slug}`} className="text-brand underline">Yayında</Link>
                          <ActionForm action={setGamePublishedAction} hidden={{ eventId: id, gameId: t.game.id, publish: "0" }} submitLabel="Yayından kaldır" variant="danger" className="space-y-0" />
                        </div>
                      ) : (
                        <ActionForm action={setGamePublishedAction} hidden={{ eventId: id, gameId: t.game.id, publish: "1" }} submitLabel="Yayınla" variant="secondary" className="space-y-0" />
                      )
                    )}
                  </td>
                </tr>
              ))}
              {monitor.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-3 text-muted">Takım yok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
