import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listAlbums, listOpenReports } from "@/server/modules/media/media.service";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { moderateAction, saveAlbumAction, saveMediaSettingsAction } from "@/app/panel/_actions/media";

export const metadata: Metadata = { title: "Medya yönetimi" };

/** Albümler, bildirilen içeriklerin moderasyonu ve medya ayarları. */
export default async function MediaManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const reports = await orNotFound(listOpenReports(actor, id));
  const [albums, event] = await Promise.all([
    listAlbums(actor, id),
    db.event.findUniqueOrThrow({ where: { id }, select: { slug: true, settings: true } }),
  ]);
  const media = parseEventSettings(event.settings).media;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href={`/panel/medya/${id}`} className="rounded-md border border-border px-3 py-1.5 hover:border-brand">Galeriyi aç</Link>
          <Link href={`/etkinlik/${event.slug}/duvar`} className="rounded-md border border-border px-3 py-1.5 hover:border-brand">Canlı paylaşım duvarı ↗</Link>
        </div>

        <section className="space-y-3">
          <h2 className="font-semibold">Bildirilen içerik <span className="text-sm text-muted">({reports.length} açık)</span></h2>
          {reports.length === 0 && <p className="text-sm text-muted">Açık bildirim yok.</p>}
          {reports.map((r) => (
            <article key={r.id} className={`${cardClass} space-y-2`}>
              <div className="flex flex-wrap items-start gap-3">
                {r.item.thumbFileId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/dosya/${r.item.thumbFileId}`} alt="" className="h-16 w-16 rounded object-cover" />
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <p>
                    <strong>{r.comment ? "Yorum" : r.item.kind === "PHOTO" ? "Fotoğraf" : "Video"}</strong>
                    {" · "}{r.comment ? r.comment.author?.fullName : r.item.uploader?.fullName}
                    {" · "}<span className="text-muted">durum: {(r.comment?.status ?? r.item.status) === "HIDDEN" ? "gizli" : "görünür"}</span>
                  </p>
                  {r.comment ? <p className="italic">“{r.comment.body}”</p> : r.item.caption && <p className="italic">“{r.item.caption}”</p>}
                  <p className="text-muted">Gerekçe: {r.reason} — {r.reporter?.fullName ?? "?"}, {formatDateTime(r.createdAt)}</p>
                  <Link href={`/panel/medya/${id}/${r.item.id}`} className="text-brand hover:underline">İçeriği aç</Link>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActionForm action={moderateAction} hidden={{ eventId: id, itemId: r.item.id, commentId: r.comment?.id ?? "", status: "HIDDEN" }} submitLabel="Gizle" variant="danger" className="flex items-end gap-2 space-y-0">
                  <input name="note" placeholder="Moderasyon notu" maxLength={500} className={`${inputClass} w-56`} />
                </ActionForm>
                <ActionForm action={moderateAction} hidden={{ eventId: id, itemId: r.item.id, commentId: r.comment?.id ?? "", status: "VISIBLE" }} submitLabel="Uygun, görünür bırak" variant="secondary" className="space-y-0" />
              </div>
            </article>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold">Albümler</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {albums.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                <span>
                  <Link href={`/panel/medya/${id}?albumId=${a.id}`} className="font-medium hover:text-brand">{a.title}</Link>
                  <span className="text-muted"> · {a.itemCount} içerik · {a.visibility === "PUBLIC" ? "herkese açık" : "etkinliğe özel"}</span>
                </span>
              </li>
            ))}
            {albums.length === 0 && <li className="px-4 py-2 text-sm text-muted">Albüm yok.</li>}
          </ul>
          <ActionForm action={saveAlbumAction} hidden={{ eventId: id }} submitLabel="Albüm oluştur" successText="Oluşturuldu." className={`${cardClass} max-w-xl`}>
            <label className="block text-sm">Başlık<input name="title" required maxLength={120} className={inputClass} /></label>
            <label className="block text-sm">Açıklama<input name="description" maxLength={1000} className={inputClass} /></label>
            <label className="block text-sm">Görünürlük
              <select name="visibility" className={inputClass}>
                <option value="EVENT">Etkinliğe özel</option>
                <option value="PUBLIC">Herkese açık</option>
              </select>
            </label>
          </ActionForm>
        </section>
      </div>

      <aside>
        <ActionForm action={saveMediaSettingsAction} hidden={{ eventId: id }} submitLabel="Kaydet" successText="Kaydedildi." className={cardClass}>
          <h2 className="font-semibold">Medya ayarları</h2>
          <label className="block text-sm">En büyük fotoğraf (MB)<input type="number" name="photoMaxMb" min={1} max={20} defaultValue={media.photoMaxMb} className={inputClass} /></label>
          <label className="block text-sm">Otomatik gizleme için bildirim sayısı<input type="number" name="autoHideReports" min={1} max={20} defaultValue={media.autoHideReports} className={inputClass} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="participantsCanPostPublic" defaultChecked={media.participantsCanPostPublic} /> Katılımcılar herkese açık paylaşım yapabilir</label>
          <p className="text-xs text-muted">Yüklenen fotoğraflar sunucuda WebP olarak yeniden kodlanır; konum ve EXIF bilgileri silinir.</p>
        </ActionForm>
      </aside>
    </div>
  );
}
