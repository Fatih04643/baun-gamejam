import Link from "next/link";

export interface GridItem {
  id: string;
  kind: "PHOTO" | "VIDEO";
  thumbFileId: string | null;
  videoUrl: string | null;
  caption: string;
  status?: "VISIBLE" | "HIDDEN";
  visibility?: "PUBLIC" | "EVENT";
  likeCount?: number;
  commentCount?: number;
  uploader?: { fullName: string } | null;
}

/** Medya ızgarası: küçük resimler tembel yüklenir (görsel optimizasyonu), video bağlantı kartı olarak gösterilir. */
export function MediaGrid({ items, hrefFor }: { items: GridItem[]; hrefFor: (item: GridItem) => string }) {
  if (items.length === 0) return <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">İçerik yok.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((item) => (
        <li key={item.id} className="overflow-hidden rounded-xl border border-border bg-surface">
          <Link href={hrefFor(item)} className="block focus-visible:outline-2 focus-visible:outline-brand">
            {item.kind === "PHOTO" && item.thumbFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/dosya/${item.thumbFileId}`} alt={item.caption || "Etkinlik fotoğrafı"} loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
            ) : (
              <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 bg-border/30 p-3 text-center text-sm">
                <span aria-hidden="true" className="text-3xl">▶</span>
                <span className="text-muted">Video</span>
              </div>
            )}
            <div className="space-y-0.5 p-2 text-xs">
              {item.caption && <p className="line-clamp-2">{item.caption}</p>}
              <p className="text-muted">
                {item.uploader?.fullName}
                {item.likeCount !== undefined ? ` · ♥ ${item.likeCount}` : ""}
                {item.commentCount !== undefined ? ` · 💬 ${item.commentCount}` : ""}
                {item.status === "HIDDEN" ? " · gizli" : ""}
                {item.visibility === "EVENT" ? " · etkinliğe özel" : ""}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
