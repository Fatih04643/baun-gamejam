import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { orNotFound } from "@/server/page-errors";
import { getTagOptions, listAlbums, listMedia } from "@/server/modules/media/media.service";
import { ActionForm } from "@/components/action-form";
import { MediaGrid } from "@/components/media/media-grid";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { uploadMediaAction } from "@/app/panel/_actions/media";

export const metadata: Metadata = { title: "Medya" };

type Props = { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string | undefined>> };

/** Etkinlik galerisi: paylaşım, albüm/tarih/takım/kişi filtreleri ve sayfalama (sunucu tarafında). */
export default async function MediaGalleryPage({ params, searchParams }: Props) {
  const { eventId } = await params;
  const sp = await searchParams;
  const actor = await getActor((await requirePageSession()).user);
  if (!hasEventPermission(actor, eventId, "event.viewInternal")) notFound();
  const filter = { albumId: sp.albumId, kind: sp.tur as "PHOTO" | "VIDEO" | undefined, teamId: sp.takim, userId: sp.kisi, from: sp.baslangic, to: sp.bitis, page: sp.sayfa };
  const data = await orNotFound(listMedia(actor, eventId, filter));
  const [albums, tags] = await Promise.all([listAlbums(actor, eventId), getTagOptions(actor, eventId)]);
  const qs = (page: number) => `?${new URLSearchParams(Object.entries({ ...sp, sayfa: String(page) }).filter((e): e is [string, string] => !!e[1]))}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/panel" className="text-sm text-muted hover:text-brand">← Panel</Link>
          <h1 className="text-2xl font-semibold">{data.event.name} · Medya</h1>
          <p className="text-sm text-muted">{data.total} içerik</p>
        </div>
        <Link href={`/etkinlik/${data.event.slug}/duvar`} className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-brand">Canlı duvar ↗</Link>
      </div>

      {data.canPost && (
        <details className={cardClass}>
          <summary className="cursor-pointer font-medium">Fotoğraf veya video paylaş</summary>
          <ActionForm action={uploadMediaAction} hidden={{ eventId }} submitLabel="Paylaş" pendingLabel="Yükleniyor…" successText="Paylaşıldı." className="mt-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">Fotoğraf (JPEG/PNG/WEBP)<input type="file" name="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block text-sm" /></label>
              <label className="block text-sm">veya video bağlantısı (YouTube/Vimeo)<input type="url" name="videoUrl" placeholder="https://youtu.be/…" className={inputClass} /></label>
            </div>
            <label className="block text-sm">Açıklama<textarea name="caption" rows={2} maxLength={1000} className={inputClass} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">Görünürlük
                <select name="visibility" className={inputClass}>
                  <option value="EVENT">Yalnızca etkinlik üyeleri</option>
                  {data.canPostPublic && <option value="PUBLIC">Herkese açık (etkinlik sayfası ve duvar)</option>}
                </select>
              </label>
              <label className="block text-sm">Albüm
                <select name="albumId" defaultValue={sp.albumId ?? ""} className={inputClass}>
                  <option value="">—</option>
                  {albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
                </select>
              </label>
              <label className="block text-sm">Kişi etiketle <span className="text-muted">(Ctrl ile çoklu seçim)</span>
                <select name="tagUserIds" multiple size={4} className={inputClass}>
                  {tags.users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                </select>
              </label>
              <label className="block text-sm">Takım etiketle
                <select name="tagTeamIds" multiple size={4} className={inputClass}>
                  {tags.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            </div>
            <p className="text-xs text-muted">Fotoğraflar küçültülür ve konum/EXIF bilgileri silinir. Uygunsuz içerik bildirilebilir ve moderatör tarafından gizlenir.</p>
          </ActionForm>
        </details>
      )}

      <form method="get" className="flex flex-wrap items-end gap-2 text-sm">
        <label>Albüm<select name="albumId" defaultValue={sp.albumId ?? ""} className={`${inputClass} w-40`}><option value="">Tümü</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
        <label>Tür<select name="tur" defaultValue={sp.tur ?? ""} className={`${inputClass} w-28`}><option value="">Tümü</option><option value="PHOTO">Fotoğraf</option><option value="VIDEO">Video</option></select></label>
        <label>Takım<select name="takim" defaultValue={sp.takim ?? ""} className={`${inputClass} w-40`}><option value="">Tümü</option>{tags.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>Kişi<select name="kisi" defaultValue={sp.kisi ?? ""} className={`${inputClass} w-44`}><option value="">Tümü</option>{tags.users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></label>
        <label>Başlangıç<input type="date" name="baslangic" defaultValue={sp.baslangic ?? ""} className={`${inputClass} w-40`} /></label>
        <label>Bitiş<input type="date" name="bitis" defaultValue={sp.bitis ?? ""} className={`${inputClass} w-40`} /></label>
        <button type="submit" className="rounded-md border border-border px-3 py-2 hover:border-brand">Filtrele</button>
        <Link href={`/panel/medya/${eventId}`} className="px-2 py-2 text-muted hover:text-brand">Temizle</Link>
      </form>

      <MediaGrid items={data.items} hrefFor={(i) => `/panel/medya/${eventId}/${i.id}`} />

      {data.pageCount > 1 && (
        <nav aria-label="Sayfalar" className="flex justify-center gap-2 text-sm">
          {data.page > 1 && <Link href={qs(data.page - 1)} className="rounded-md border border-border px-3 py-1.5">← Önceki</Link>}
          <span className="px-3 py-1.5 text-muted">{data.page} / {data.pageCount}</span>
          {data.page < data.pageCount && <Link href={qs(data.page + 1)} className="rounded-md border border-border px-3 py-1.5">Sonraki →</Link>}
        </nav>
      )}
    </div>
  );
}
