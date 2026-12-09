import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { listApplications } from "@/server/modules/applications/evaluation.service";
import { formatDate, formatGpa } from "@/lib/format";
import { APP_STATUS_LABELS, CATEGORY_LABELS } from "../labels";

export const metadata: Metadata = { title: "Başvurular" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

const select = "rounded-md border border-border bg-surface px-2 py-1.5 text-sm";

export default async function ApplicationsPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await requirePageSession();
  const actor = await getActor(session.user);

  const [{ items, total, pageCount, query }, faculties] = await Promise.all([
    listApplications(actor, id, sp),
    db.faculty.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const canExport = hasEventPermission(actor, id, "application.export");

  const pageHref = (page: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v && k !== "page") p.set(k, v);
    p.set("page", String(page));
    return `?${p.toString()}`;
  };

  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-4" role="search">
        <label className="flex flex-col text-xs text-muted">
          Ara
          <input name="q" defaultValue={query.q} placeholder="Ad, öğrenci no, e-posta" className={`${select} w-56`} />
        </label>
        <label className="flex flex-col text-xs text-muted">
          Kategori
          <select name="category" defaultValue={query.category ?? ""} className={select}>
            <option value="">Tümü</option>
            {Object.entries(CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-xs text-muted">
          Durum
          <select name="status" defaultValue={query.status ?? ""} className={select}>
            <option value="">Tümü</option>
            {Object.entries(APP_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-xs text-muted">
          Sınıf
          <select name="classYear" defaultValue={query.classYear?.toString() ?? ""} className={select}>
            <option value="">Tümü</option>
            {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-xs text-muted">
          Fakülte
          <select name="facultyId" defaultValue={query.facultyId ?? ""} className={`${select} max-w-48`}>
            <option value="">Tümü</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-xs text-muted">
          Sırala
          <select name="sort" defaultValue={query.sort} className={select}>
            <option value="score">Puan</option>
            <option value="submittedAt">Başvuru tarihi</option>
            <option value="name">Ad</option>
            <option value="gpa">GNO</option>
          </select>
        </label>
        <button type="submit" className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-brand-contrast">Filtrele</button>
        <Link href="?" className="px-2 py-1.5 text-sm text-muted hover:text-brand">Temizle</Link>
        {canExport && (
          <a href={`/api/etkinlik/${id}/basvurular.csv`} className="ml-auto rounded-md border border-border px-3 py-1.5 text-sm hover:border-brand">
            CSV indir
          </a>
        )}
      </form>

      <p className="text-sm text-muted">{total} başvuru</p>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Bu filtreye uyan başvuru yok.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Aday</th>
                <th scope="col" className="px-3 py-2 font-medium">Bölüm</th>
                <th scope="col" className="px-3 py-2 font-medium">Sınıf</th>
                <th scope="col" className="px-3 py-2 font-medium">GNO</th>
                <th scope="col" className="px-3 py-2 font-medium">Kategori</th>
                <th scope="col" className="px-3 py-2 font-medium">Puan</th>
                <th scope="col" className="px-3 py-2 font-medium">Durum</th>
                <th scope="col" className="px-3 py-2 font-medium">Tarih</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">
                    <Link href={`/panel/etkinlik/${id}/basvurular/${a.id}`} className="font-medium hover:text-brand">{a.fullName}</Link>
                    <div className="text-xs text-muted">
                      {a.studentNumber}
                      {a.previouslyRejectedCount > 0 && <span className="ml-2 rounded bg-amber-500/15 px-1.5 text-amber-700 dark:text-amber-300">Önceki ret ×{a.previouslyRejectedCount}</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-muted">{a.department.name}</td>
                  <td className="px-3 py-2">{a.classYear}</td>
                  <td className="px-3 py-2">{formatGpa(a.gpa)}</td>
                  <td className="px-3 py-2">{CATEGORY_LABELS[a.category]}</td>
                  <td className="px-3 py-2">
                    {a.computedScore ?? "—"}
                    {!a.scoredByMe && a.status !== "WITHDRAWN" && <span className="ml-1 text-xs text-muted">(puanlamadınız)</span>}
                  </td>
                  <td className="px-3 py-2">
                    {APP_STATUS_LABELS[a.status]}
                    {a.isManualDecision && <span className="ml-1 text-xs text-muted">(manuel)</span>}
                  </td>
                  <td className="px-3 py-2 text-muted">{formatDate(a.submittedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && (
        <nav aria-label="Sayfalar" className="flex items-center gap-3 text-sm">
          {query.page > 1 && <Link href={pageHref(query.page - 1)} className="hover:text-brand">← Önceki</Link>}
          <span className="text-muted">Sayfa {query.page} / {pageCount}</span>
          {query.page < pageCount && <Link href={pageHref(query.page + 1)} className="hover:text-brand">Sonraki →</Link>}
        </nav>
      )}
    </div>
  );
}
