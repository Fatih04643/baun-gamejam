import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getBudgetReport, listSponsors } from "@/server/modules/organization/organization.service";
import { formatDate, formatMoney } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { Stat } from "@/components/bar-chart";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { deleteBudgetEntryAction, deleteSponsorAction, saveBudgetEntryAction, saveSponsorAction } from "@/app/panel/_actions/organization";

export const metadata: Metadata = { title: "Sponsor ve bütçe" };

/** Sponsorlar, gelir/gider kayıtları ve otomatik hesaplanan maliyet raporu. */
export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const report = await orNotFound(getBudgetReport(actor, id));
  const sponsors = await listSponsors(id, false);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Maliyet raporu</h2>
          <div className="flex gap-2 text-sm">
            {(["xlsx", "csv", "pdf"] as const).map((f) => (
              <a key={f} href={`/api/rapor/${id}?tur=butce&bicim=${f}`} className="rounded-md border border-border px-3 py-1.5 hover:border-brand">{f.toUpperCase()}</a>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Gelir" value={formatMoney(report.totals.income)} />
          <Stat label="Gider" value={formatMoney(report.totals.expense)} />
          <Stat label="Bakiye" value={formatMoney(report.totals.balance)} hint={report.totals.balance < 0 ? "Açık var" : undefined} />
          <Stat label="Ayni katkı" value={formatMoney(report.totals.inKindValue)} hint="bütçe toplamına girmez" />
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Tür</th>
                <th scope="col" className="px-3 py-2 font-medium">Kalem</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Tutar</th>
                <th scope="col" className="px-3 py-2 font-medium">Kaynak</th>
              </tr>
            </thead>
            <tbody>
              {report.lines.map((l) => (
                <tr key={`${l.kind}-${l.category}-${l.source}`} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">{l.kind === "INCOME" ? "Gelir" : "Gider"}</td>
                  <td className="px-3 py-2">{l.category}{l.note ? <span className="text-muted"> ({l.note})</span> : null}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(l.amount)}</td>
                  <td className="px-3 py-2 text-muted">{l.source === "auto" ? "otomatik" : "elle"}</td>
                </tr>
              ))}
              {report.lines.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-muted">Kayıt yok.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">Nakdi sponsorluk, eğitmen hakedişleri ve ikram planları otomatik yansır; bunları ayrıca elle girmeyin.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h2 className="font-semibold">Sponsorlar</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {sponsors.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <div className="flex items-center gap-3">
                  {s.logoFileId && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/dosya/${s.logoFileId}`} alt="" className="h-8 w-8 rounded object-contain" />
                  )}
                  <div>
                    <p className="font-medium">{s.name} <span className="text-xs text-muted">· {s.category}{s.isPublic ? "" : " · gizli"}</span></p>
                    <p className="text-xs text-muted">
                      {s.supportType === "CASH" ? `Nakdi: ${formatMoney(Number(s.cashAmount))}` : `Ayni: ${s.inKindDescription} (${formatMoney(Number(s.inKindValue))})`}
                    </p>
                  </div>
                </div>
                <ActionForm action={deleteSponsorAction} hidden={{ eventId: id, sponsorId: s.id }} submitLabel="Sil" variant="danger" confirmText={`${s.name} silinsin mi?`} className="space-y-0" />
              </li>
            ))}
            {sponsors.length === 0 && <li className="px-4 py-3 text-sm text-muted">Sponsor yok.</li>}
          </ul>
          <ActionForm action={saveSponsorAction} hidden={{ eventId: id }} submitLabel="Sponsor ekle" successText="Eklendi." className={cardClass}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Ad<input name="name" required maxLength={120} className={inputClass} /></label>
              <label className="block text-sm">Kategori<input name="category" required placeholder="Ana sponsor, destekçi…" maxLength={60} className={inputClass} /></label>
            </div>
            <label className="block text-sm">Web sitesi<input name="url" type="url" placeholder="https://" className={inputClass} /></label>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="block text-sm">Destek türü
                <select name="supportType" className={inputClass}><option value="CASH">Nakdi</option><option value="IN_KIND">Ayni</option></select>
              </label>
              <label className="block text-sm">Nakdi tutar (TL)<input name="cashAmount" type="number" min={0} step="0.01" className={inputClass} /></label>
              <label className="block text-sm">Ayni değer (TL)<input name="inKindValue" type="number" min={0} step="0.01" className={inputClass} /></label>
            </div>
            <label className="block text-sm">Ayni destek açıklaması<input name="inKindDescription" maxLength={500} className={inputClass} /></label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Logo (PNG/JPEG/WEBP, en fazla 2 MB)<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" /></label>
              <label className="block text-sm">Sıra<input name="order" type="number" min={0} defaultValue={0} className={inputClass} /></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPublic" defaultChecked /> Etkinlik sayfasında göster</label>
          </ActionForm>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold">Gelir ve gider kayıtları</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {report.entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <div>
                  <p><span className={e.kind === "INCOME" ? "text-brand" : "text-danger"}>{e.kind === "INCOME" ? "+" : "−"}{formatMoney(e.amount)}</span> · {e.category}</p>
                  <p className="text-xs text-muted">{formatDate(e.occurredOn)} · {e.description}{e.sponsor ? ` · ${e.sponsor.name}` : ""}</p>
                </div>
                <ActionForm action={deleteBudgetEntryAction} hidden={{ eventId: id, entryId: e.id }} submitLabel="Sil" variant="danger" confirmText="Kayıt silinsin mi?" className="space-y-0" />
              </li>
            ))}
            {report.entries.length === 0 && <li className="px-4 py-3 text-sm text-muted">Kayıt yok.</li>}
          </ul>
          <ActionForm action={saveBudgetEntryAction} hidden={{ eventId: id }} submitLabel="Kaydet" successText="Kaydedildi." className={cardClass}>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="block text-sm">Tür<select name="kind" className={inputClass}><option value="EXPENSE">Gider</option><option value="INCOME">Gelir</option></select></label>
              <label className="block text-sm">Kategori<input name="category" required list="budget-categories" maxLength={60} className={inputClass} /></label>
              <label className="block text-sm">Tutar (TL)<input name="amount" type="number" min={0.01} step="0.01" required className={inputClass} /></label>
            </div>
            <datalist id="budget-categories">
              {["Ulaşım", "Konaklama", "Malzeme", "Basılı materyal", "Ödül", "Tanıtım", "Yazılım lisansı", "Diğer"].map((c) => <option key={c} value={c} />)}
            </datalist>
            <label className="block text-sm">Açıklama<input name="description" required maxLength={300} className={inputClass} /></label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Tarih<input name="occurredOn" type="date" defaultValue={today} required className={inputClass} /></label>
              <label className="block text-sm">İlgili sponsor
                <select name="sponsorId" className={inputClass}>
                  <option value="">—</option>
                  {sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </div>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
