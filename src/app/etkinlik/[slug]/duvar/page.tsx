import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/server/errors";
import { getWall } from "@/server/modules/media/media.service";
import { LiveWall } from "./wall";

export const metadata: Metadata = { title: "Canlı paylaşım duvarı" };
export const dynamic = "force-dynamic";

/** Büyük ekran için canlı paylaşım duvarı (yalnızca herkese açık, moderasyondan geçmiş fotoğraflar). */
export default async function WallPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const wall = await getWall(slug).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  return (
    <div className="-mx-4 -my-8 min-h-screen bg-slate-950 px-6 py-6 text-white">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-3xl font-bold">{wall.event.name}</h1>
        <Link href={`/etkinlik/${slug}`} className="text-sm text-white/60 hover:text-white">Etkinlik sayfası</Link>
      </div>
      <LiveWall slug={slug} initial={wall.items} />
    </div>
  );
}
