import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getMediaItem } from "@/server/modules/media/media.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { commentAction, deleteCommentAction, deleteMediaAction, likeAction, moderateAction, reportAction } from "@/app/panel/_actions/media";

export const metadata: Metadata = { title: "Paylaşım" };

type Props = { params: Promise<{ eventId: string; itemId: string }> };

/** Paylaşım ayrıntısı: beğeni, yorum, etiketler, uygunsuz içerik bildirimi ve moderasyon. */
export default async function MediaItemPage({ params }: Props) {
  const { eventId, itemId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const { event, item, canInteract, canModerate, canDelete } = await orNotFound(getMediaItem(actor, eventId, itemId));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3">
        <Link href={`/panel/medya/${eventId}`} className="text-sm text-muted hover:text-brand">← {event.name} · Medya</Link>
        {item.status === "HIDDEN" && (
          <p role="status" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">Bu içerik gizlendi{item.moderationNote ? `: ${item.moderationNote}` : "."}</p>
        )}
        {item.kind === "PHOTO" && item.fileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/dosya/${item.fileId}`} alt={item.caption || "Etkinlik fotoğrafı"} width={item.width ?? undefined} height={item.height ?? undefined} className="max-h-[75vh] w-full rounded-xl border border-border bg-black/5 object-contain" />
        ) : (
          <a href={item.videoUrl ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className={`${cardClass} block text-brand hover:underline`}>▶ Videoyu aç: {item.videoUrl}</a>
        )}
        {item.caption && <p className="whitespace-pre-line">{item.caption}</p>}
        <p className="text-sm text-muted">
          {item.uploader?.fullName ?? "Silinmiş kullanıcı"} · {formatDateTime(item.createdAt)} · {item.visibility === "PUBLIC" ? "herkese açık" : "etkinliğe özel"}
          {item.album ? ` · ${item.album.title}` : ""}
        </p>
        {item.tags.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm" aria-label="Etiketler">
            {item.tags.map((t) => (
              <li key={t.id}>
                <Link href={`/panel/medya/${eventId}?${t.team ? `takim=${t.team.id}` : `kisi=${t.user?.id}`}`} className="rounded-full border border-border px-2 py-0.5 hover:border-brand">
                  {t.team ? `👥 ${t.team.name}` : `@${t.user?.fullName}`}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {canInteract ? (
            <ActionForm action={likeAction} hidden={{ eventId, itemId: item.id }} submitLabel={`${item.likedByMe ? "♥ Beğendin" : "♡ Beğen"} (${item.likeCount})`} variant="secondary" className="space-y-0" />
          ) : (
            <span className="text-sm text-muted">♥ {item.likeCount}</span>
          )}
          {canDelete && (
            <ActionForm action={deleteMediaAction} hidden={{ eventId, itemId: item.id }} submitLabel="Sil" variant="danger" confirmText="Paylaşım ve dosyası kalıcı olarak silinecek. Emin misiniz?" className="space-y-0" />
          )}
        </div>
        {canModerate && (
          <div className="flex flex-wrap gap-2">
            <ActionForm action={moderateAction} hidden={{ eventId, itemId: item.id, status: item.status === "HIDDEN" ? "VISIBLE" : "HIDDEN" }} submitLabel={item.status === "HIDDEN" ? "Görünür yap" : "Gizle (moderasyon)"} variant={item.status === "HIDDEN" ? "secondary" : "danger"} className="flex items-end gap-2 space-y-0">
              <input name="note" placeholder="Moderasyon notu" maxLength={500} className={`${inputClass} w-56`} />
            </ActionForm>
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <section className="space-y-2">
          <h2 className="font-semibold">Yorumlar ({item.comments.length})</h2>
          <ul className="space-y-2">
            {item.comments.map((c) => (
              <li key={c.id} className={`${cardClass} space-y-1 text-sm`}>
                <p><strong>{c.author?.fullName ?? "Silinmiş kullanıcı"}</strong> <span className="text-xs text-muted">{formatDateTime(c.createdAt)}{c.status === "HIDDEN" ? " · gizli" : ""}</span></p>
                <p className="whitespace-pre-line">{c.body}</p>
                <div className="flex flex-wrap gap-2">
                  {(canModerate || c.author?.id === actor.userId) && (
                    <ActionForm action={deleteCommentAction} hidden={{ eventId, commentId: c.id }} submitLabel="Sil" variant="danger" confirmText="Yorum silinsin mi?" className="space-y-0" />
                  )}
                  {canModerate && (
                    <ActionForm action={moderateAction} hidden={{ eventId, itemId: item.id, commentId: c.id, status: c.status === "HIDDEN" ? "VISIBLE" : "HIDDEN" }} submitLabel={c.status === "HIDDEN" ? "Göster" : "Gizle"} variant="secondary" className="space-y-0" />
                  )}
                  {canInteract && c.author?.id !== actor.userId && (
                    <details>
                      <summary className="cursor-pointer text-xs text-muted">Bildir</summary>
                      <ActionForm action={reportAction} hidden={{ eventId, itemId: item.id, commentId: c.id }} submitLabel="Bildir" variant="secondary" successText="Bildirildi." className="mt-1">
                        <input name="reason" required minLength={5} maxLength={500} placeholder="Gerekçe" className={inputClass} />
                      </ActionForm>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {canInteract && (
            <ActionForm action={commentAction} hidden={{ eventId, itemId: item.id }} submitLabel="Yorum yap" className="space-y-2">
              <label className="sr-only" htmlFor="body">Yorum</label>
              <textarea id="body" name="body" required rows={2} maxLength={1000} className={inputClass} />
            </ActionForm>
          )}
        </section>

        {canInteract && item.uploader?.id !== actor.userId && (
          <details className={cardClass}>
            <summary className="cursor-pointer text-sm font-medium">Uygunsuz içerik bildir</summary>
            <ActionForm action={reportAction} hidden={{ eventId, itemId: item.id }} submitLabel="Bildir" variant="danger" successText="Bildiriminiz alındı; moderatör inceleyecek." className="mt-2">
              <textarea name="reason" required minLength={5} maxLength={500} rows={2} placeholder="Neden uygunsuz?" className={inputClass} />
            </ActionForm>
          </details>
        )}
      </aside>
    </div>
  );
}
