import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getEventReport, getYearComparison, REPORT_SECTIONS } from "@/server/modules/reports/reports.service";
import { formatDate, formatMoney } from "@/lib/format";
import { BarChart, Stat } from "@/components/bar-chart";
import { cardClass, inputClass } from "@/app/panel/jam/labels";

export const metadata: Metadata = { title: "Raporlar" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function Exports({ eventId, section, category }: { eventId: string; section: string; category?: string }) {
  const q = category ? `&kategori=${category}` : "";
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {(["xlsx", "csv", "pdf"] as const).map((f) => (
        <a key={f} href={`/api/rapor/${eventId}?tur=${section}&bicim=${f}${q}`} className="rounded border border-border px-2 py-1 hover:border-brand">{f.toUpperCase()}</a>
      ))}
    </div>
  );
}

function Section({ title, eventId, section, category, children }: { title: string; eventId: string; section: string; category?: string; children: React.ReactNode }) {
  return (
    <section className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <Exports eventId={eventId} section={section} category={category} />
      </div>
      {children}
    </section>
  );
}

/** Yönetim paneli istatistikleri: grafik, tablo, filtre ve Excel/CSV/PDF çıktıları. */
export default async function ReportsPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await getActor((await requirePageSession()).user);
  const report = await orNotFound(getEventReport(actor, id, { category: typeof sp.kategori === "string" ? sp.kategori : undefined }));
  const comparison = await getYearComparison(actor);
  const cat = report.filter.category;
  const a = report.applications;

  return (
    <div className="space-y-6">
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm">Katılımcı kategorisi
          <select name="kategori" defaultValue={cat ?? ""} className={`${inputClass} w-48`}>
            <option value="">Tümü</option>
            <option value="PROGRAMMER">Programcı</option>
            <option value="DESIGNER">Tasarımcı</option>
          </select>
        </label>
        <button type="submit" className="rounded-md border border-border px-3 py-2 text-sm hover:border-brand">Filtrele</button>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <span className="text-muted">{REPORT_SECTIONS.tumu}:</span>
          <Exports eventId={id} section="tumu" category={cat} />
        </div>
      </form>

      <Section title="Başvuru ve seçim" eventId={id} section="basvuru" category={cat}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Başvuru" value={a.total} />
          <Stat label="Kabul" value={a.accepted} />
          <Stat label="Ret" value={a.rejected} />
          <Stat label="Kabul oranı" value={`%${a.acceptanceRate}`} />
          <Stat label="Tekrar başvuran" value={a.repeatApplicants} hint="önceki yıllarda kabul edilmemiş" />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <BarChart title="Duruma göre" data={a.byStatus.map((s) => ({ label: s.label, value: s.count }))} />
          <BarChart title="Kategoriye göre (başvuru / kabul)" data={a.byCategory.map((c) => ({ label: c.label, value: c.count, secondary: c.accepted }))} />
          <BarChart title="Fakülteye göre" data={a.byFaculty.map((f) => ({ label: f.label, value: f.count }))} />
          <BarChart title="Sınıfa göre" data={a.byClass.map((c) => ({ label: c.label, value: c.count }))} />
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-muted">Bölümlere göre ({a.byDepartment.length})</summary>
          <BarChart title="Bölüm" data={a.byDepartment.map((d) => ({ label: d.label, value: d.count }))} />
        </details>
      </Section>

      <Section title="Eğitim ve devam" eventId={id} section="egitim" category={cat}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Gerçekleşen eğitim" value={`${report.training.heldCount} / ${report.training.sessionCount}`} hint={report.training.cancelledCount ? `${report.training.cancelledCount} iptal` : undefined} />
          <Stat label="Eğitim saati" value={report.training.plannedHours} />
          <Stat label="Ortalama devam" value={report.training.averageRate === null ? "—" : `%${report.training.averageRate}`} />
          <Stat label="Devam koşulunu sağlayan" value={`${report.training.meetsRequirement} / ${report.training.participantCount}`} hint={report.training.minRatePercent !== null ? `eşik %${report.training.minRatePercent}` : undefined} />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <BarChart title="Devam oranı dağılımı" data={report.training.rateBuckets.map((b) => ({ label: b.label, value: b.count }))} />
          <BarChart title="Oturum katılımı" data={report.training.sessions.map((s) => ({ label: `${formatDate(s.date)} · ${s.title}`, value: s.attended }))} />
        </div>
      </Section>

      <Section title="Eğitmen hakedişleri" eventId={id} section="hakedis">
        <BarChart title="Duruma göre tutar" data={report.fees.byStatus.map((s) => ({ label: `${s.label} (${s.count})`, value: s.amount }))} format={formatMoney} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted"><tr><th scope="col" className="py-2 font-medium">Eğitmen</th><th scope="col" className="py-2 text-right font-medium">Saat</th><th scope="col" className="py-2 text-right font-medium">Bekleyen</th><th scope="col" className="py-2 text-right font-medium">Onaylı</th><th scope="col" className="py-2 text-right font-medium">Ödenen</th></tr></thead>
            <tbody>
              {report.fees.people.map((p) => (
                <tr key={p.name} className="border-b border-border last:border-0 tabular-nums">
                  <td className="py-1.5">{p.name}</td><td className="text-right">{Math.round(p.minutes / 6) / 10}</td>
                  <td className="text-right">{formatMoney(p.pending)}</td><td className="text-right">{formatMoney(p.approved)}</td><td className="text-right">{formatMoney(p.paid)}</td>
                </tr>
              ))}
              {report.fees.people.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-muted">Hakediş yok.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Takım teslimleri" eventId={id} section="teslim">
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Takım" value={report.submissions.teamCount} />
          <Stat label="Teslim eden" value={report.submissions.withGame} />
          <Stat label="Kesinleştiren" value={report.submissions.finalized} />
          <Stat label="Yayınlanan" value={report.submissions.published} />
        </div>
        <BarChart title="Takım başına sürüm sayısı" data={report.submissions.teams.map((t) => ({ label: t.name, value: t.versions }))} />
      </Section>

      <Section title="Jüri ve sonuçlar" eventId={id} section="juri">
        {report.jury ? (
          <BarChart
            title={`Gönderilen değerlendirme (${report.jury.gameCount} oyun, ${report.jury.missing} eksik)`}
            data={report.jury.jurors.map((j) => ({ label: j.fullName, value: j.submitted, secondary: j.drafts }))}
          />
        ) : (
          <p className="text-sm text-muted">Jüri verisi yok.</p>
        )}
        {report.results.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {report.results.map((c) => (
              <div key={c.name}>
                <p className="text-sm font-medium">{c.name}</p>
                <ol className="text-sm">
                  {c.ranking.map((r) => (
                    <li key={`${r.rank}-${r.title}`} className={r.rank <= c.winners ? "font-medium" : "text-muted"}>{r.rank}. {r.title} <span className="tabular-nums text-muted">({r.score})</span></li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </Section>

      {report.budget && (
        <Section title="Bütçe ve maliyet" eventId={id} section="butce">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Gelir" value={formatMoney(report.budget.totals.income)} />
            <Stat label="Gider" value={formatMoney(report.budget.totals.expense)} />
            <Stat label="Bakiye" value={formatMoney(report.budget.totals.balance)} />
          </div>
          <BarChart title="Gider kalemleri" data={report.budget.lines.filter((l) => l.kind === "EXPENSE").map((l) => ({ label: l.category, value: l.amount }))} format={formatMoney} />
        </Section>
      )}

      <section className={`${cardClass} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Yıllar arası karşılaştırma</h2>
          <div className="flex gap-1.5 text-xs">
            {(["xlsx", "csv", "pdf"] as const).map((f) => (
              <a key={f} href={`/api/rapor/karsilastirma?bicim=${f}`} className="rounded border border-border px-2 py-1 hover:border-brand">{f.toUpperCase()}</a>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted">Yalnızca organizatörü olduğunuz etkinlikler (sistem yöneticisi tümünü görür).</p>
        <div className="grid gap-6 md:grid-cols-2">
          <BarChart title="Başvuru / kabul" data={comparison.map((r) => ({ label: `${r.year} · ${r.name}`, value: r.applications, secondary: r.accepted }))} />
          <BarChart title="Yayınlanan oyun" data={comparison.map((r) => ({ label: `${r.year} · ${r.name}`, value: r.games }))} />
          <BarChart title="Eğitim saati" data={comparison.map((r) => ({ label: `${r.year} · ${r.name}`, value: r.trainingHours }))} />
          <BarChart title="Gider" data={comparison.map((r) => ({ label: `${r.year} · ${r.name}`, value: r.expense }))} format={formatMoney} />
        </div>
      </section>
    </div>
  );
}
