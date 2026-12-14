import type { Metadata } from "next";
import Link from "next/link";
import { searchArchive } from "@/server/modules/archive/archive.service";

export const metadata: Metadata = { title: "Etkinlik arşivi" };
export const dynamic = "force-dynamic";

/** Geçmiş ve güncel etkinlikler: yıla göre filtre, ada/açıklamaya göre arama, sayfalama (sunucu tarafında). */
export default async function ArchivePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const data = await searchArchive({ q: sp.q, year: sp.yil, page: sp.sayfa });
  const qs = (page: number) =>
    `?${new URLSearchParams(Object.entries({ q: data.filter.q, yil: data.filter.year ? String(data.filter.year) : undefined, sayfa: String(page) }).filter((e): e is [string, string] => !!e[1]))}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Etkinlik arşivi</h1>
        <p className="text-sm text-muted">{data.total} etkinlik</p>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2" role="search">
        <label className="text-sm">Ara<input name="q" defaultValue={data.filter.q ?? ""} placeholder="Etkinlik adı veya açıklama" className="mt-1 block w-64 rounded-md border border-border bg-surface px-3 py-2" /></label>
        <label className="text-sm">Yıl
          <select name="yil" defaultValue={data.filter.year ?? ""} className="mt-1 block rounded-md border border-border bg-surface px-3 py-2">
            <option value="">Tümü</option>
            {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-brand-contrast">Filtrele</button>
      </form>

      {data.events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Sonuç bulunamadı.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.events.map((e) => (
            <li key={e.id}>
              <Link href={`/etkinlik/${e.slug}`} className="block h-full overflow-hidden rounded-xl border border-border bg-surface hover:border-brand">
                <div className="h-2" style={{ background: `linear-gradient(90deg, ${e.activeTheme?.backgroundColor ?? "#0b1120"}, ${e.activeTheme?.primaryColor ?? "#0f766e"})` }} />
                <div className="space-y-1 p-4">
                  <p className="text-xs text-muted">{e.year}{e.location ? ` · ${e.location}` : ""} · {e.status === "ARCHIVED" ? "Tamamlandı" : "Devam ediyor"}</p>
                  <h2 className="font-semibold">{e.name}</h2>
                  <p className="line-clamp-2 text-sm text-muted">{e.description}</p>
                  <p className="text-xs text-muted">{e._count.teams} takım · {e._count.games} oyun</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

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
