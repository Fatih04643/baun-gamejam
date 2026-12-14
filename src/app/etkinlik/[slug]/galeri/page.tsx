import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { getCurrentSession } from "@/server/auth/session";
import { getActor } from "@/server/auth/guards";
import { listMedia } from "@/server/modules/media/media.service";
import { MediaGrid } from "@/components/media/media-grid";

export const metadata: Metadata = { title: "Galeri" };
export const dynamic = "force-dynamic";

/** Herkese açık galeri: yalnızca herkese açık ve görünür içerik (üye girişliyse etkinliğe özel içerik de). */
export default async function PublicGalleryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const event = await db.event.findFirst({ where: { slug, status: { in: ["PUBLISHED", "ARCHIVED"] } }, select: { id: true } });
  if (!event) notFound();
  const session = await getCurrentSession();
  const actor = session && !session.user.mustChangePassword ? await getActor(session.user) : null;
  const data = await listMedia(actor, event.id, { page: sp.sayfa, albumId: sp.albumId });

  return (
    <div className="space-y-4">
      <Link href={`/etkinlik/${slug}`} className="text-sm text-muted hover:text-brand">← {data.event.name}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Galeri</h1>
        <Link href={`/etkinlik/${slug}/duvar`} className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-brand">Canlı duvar ↗</Link>
      </div>
      <MediaGrid
        items={data.items}
        hrefFor={(i) => (actor && data.canPost ? `/panel/medya/${event.id}/${i.id}` : i.kind === "PHOTO" ? `/api/dosya/${data.items.find((x) => x.id === i.id)?.fileId}` : (i.videoUrl ?? "#"))}
      />
      {data.pageCount > 1 && (
        <nav aria-label="Sayfalar" className="flex justify-center gap-2 text-sm">
          {data.page > 1 && <Link href={`?sayfa=${data.page - 1}`} className="rounded-md border border-border px-3 py-1.5">← Önceki</Link>}
          <span className="px-3 py-1.5 text-muted">{data.page} / {data.pageCount}</span>
          {data.page < data.pageCount && <Link href={`?sayfa=${data.page + 1}`} className="rounded-md border border-border px-3 py-1.5">Sonraki →</Link>}
        </nav>
      )}
    </div>
  );
}
