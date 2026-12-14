"use client";

import { useEffect, useRef, useState } from "react";

interface WallItem {
  id: string;
  src: string;
  thumb: string;
  caption: string;
  author: string;
  createdAt: string;
}

/**
 * Büyük ekran canlı paylaşım duvarı: 15 saniyede bir yalnızca YENİ paylaşımları ister (since), en yeni
 * içerik büyük gösterilir ve 8 saniyede bir sıradakine geçilir. Sekme gizliyken istek atılmaz.
 */
export function LiveWall({ slug, initial }: { slug: string; initial: WallItem[] }) {
  const [items, setItems] = useState(initial);
  const [index, setIndex] = useState(0);
  const latest = useRef(initial[0]?.createdAt ?? null);

  useEffect(() => {
    const poll = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/duvar/${encodeURIComponent(slug)}${latest.current ? `?since=${encodeURIComponent(latest.current)}` : ""}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { items: WallItem[] };
        if (data.items.length) {
          latest.current = data.items[0]!.createdAt;
          setItems((prev) => [...data.items, ...prev.filter((p) => !data.items.some((n) => n.id === p.id))].slice(0, 60));
          setIndex(0);
        }
      } catch {
        /* ağ kesintisinde sonraki turda yeniden denenir */
      }
    };
    const timer = setInterval(poll, 15_000);
    return () => clearInterval(timer);
  }, [slug]);

  useEffect(() => {
    if (items.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % Math.min(items.length, 20)), 8_000);
    return () => clearInterval(timer);
  }, [items.length]);

  if (items.length === 0) {
    return <p className="py-24 text-center text-2xl text-white/70">Henüz herkese açık paylaşım yok. İlk fotoğrafı siz paylaşın!</p>;
  }
  const current = items[index] ?? items[0]!;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
      <figure className="relative overflow-hidden rounded-2xl bg-black" aria-live="polite">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={current.id} src={current.src} alt={current.caption || "Etkinlik fotoğrafı"} className="h-[70vh] w-full object-contain" />
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-6 text-white">
          {current.caption && <p className="text-2xl font-medium">{current.caption}</p>}
          <p className="text-white/70">{current.author}</p>
        </figcaption>
      </figure>
      <ul className="grid max-h-[70vh] grid-cols-3 gap-2 overflow-hidden lg:grid-cols-2">
        {items.slice(0, 18).map((item, i) => (
          <li key={item.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.thumb} alt="" loading="lazy" className={`aspect-square w-full rounded-lg object-cover ${i === index ? "ring-4 ring-white" : "opacity-70"}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}
