import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getFeeOverview, listFeeRates } from "@/server/modules/training/fees.service";
import { listAssignableStaff, listTrainingSessions } from "@/server/modules/training/training.service";
import { formatDate, formatDateTime, formatMinutes, formatMoney } from "@/lib/format";
import { PAYOUT_LABELS, STAFF_ROLE_LABELS } from "@/app/panel/egitim/labels";
import { ApproveMinutesForm, PayoutActions, RateForm } from "./fee-forms";

export const metadata: Metadata = { title: "Eğitmen ücretleri" };

export default async function FeesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const [overview, rates, staff, sessions] = await Promise.all([
    orNotFound(getFeeOverview(actor, id)),
    orNotFound(listFeeRates(actor, id)),
    orNotFound(listAssignableStaff(actor, id)),
    orNotFound(listTrainingSessions(actor, id)),
  ]);

  return (
    <div className="space-y-8">
      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["Etkinlik toplam maliyeti", overview.total.amount],
          ["Ödeme bekliyor", overview.total.pending],
          ["Onaylandı", overview.total.approved],
          ["Ödendi", overview.total.paid],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border border-border bg-surface p-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-lg font-semibold">{formatMoney(value as number)}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="tarifeler" className="space-y-3">
        <h2 id="tarifeler" className="text-lg font-semibold">Ücret tarifeleri</h2>
        <RateForm
          eventId={id}
          people={staff.map((s) => ({ id: s.userId, label: s.fullName, role: s.role }))}
          sessions={sessions.filter((s) => s.status !== "CANCELLED").map((s) => ({ id: s.id, label: `${s.title} (${formatDate(s.startsAt)})` }))}
        />
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left">
              <tr>
                <th scope="col" className="p-2">Rol</th>
                <th scope="col" className="p-2">Kişi</th>
                <th scope="col" className="p-2">Eğitim</th>
                <th scope="col" className="p-2 text-right">Saatlik</th>
                <th scope="col" className="p-2">Durum</th>
                <th scope="col" className="p-2">Tanımlayan</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id} className={`border-t border-border ${r.isActive ? "" : "text-muted line-through"}`}>
                  <td className="p-2">{STAFF_ROLE_LABELS[r.role]}</td>
                  <td className="p-2">{r.user?.fullName ?? "Herkes"}</td>
                  <td className="p-2">{r.session?.title ?? "Tümü"}</td>
                  <td className="p-2 text-right">{formatMoney(Number(r.hourlyRate))}</td>
                  <td className="p-2">{r.isActive ? "Geçerli" : "Eski"}</td>
                  <td className="p-2 text-xs">{r.createdBy.fullName} · {formatDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="onay" className="space-y-3">
        <h2 id="onay" className="text-lg font-semibold">Süre onayı bekleyenler ({overview.toApprove.length})</h2>
        <ul className="space-y-2">
          {overview.toApprove.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <p className="font-medium">{s.user.fullName} <span className="text-muted">· {STAFF_ROLE_LABELS[s.role]}</span></p>
                <p className="text-xs text-muted">
                  {s.session.title} · {formatDateTime(s.session.startsAt)} · Planlanan {formatMinutes(s.session.plannedMinutes)} ·{" "}
                  {s.reportedMinutes !== null ? `Bildirilen ${formatMinutes(s.reportedMinutes)}` : "Süre bildirilmedi"} ·{" "}
                  {s.rate !== null ? `Tarife ${formatMoney(s.rate)}/sa` : <span className="text-danger">Tarife yok</span>}
                </p>
              </div>
              {s.started ? (
                <ApproveMinutesForm eventId={id} sessionId={s.session.id} staffUserId={s.userId} suggested={s.suggestedMinutes} />
              ) : (
                <span className="text-xs text-muted">Eğitim henüz yapılmadı</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="hakedisler" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="hakedisler" className="text-lg font-semibold">Hakedişler</h2>
          <a href={`/api/etkinlik/${id}/hakedisler.csv`} className="text-sm text-brand underline">Ödeme raporunu indir (CSV)</a>
        </div>
        <ul className="space-y-2">
          {overview.payouts.map((p) => (
            <li key={p.id} className="grid gap-3 rounded-xl border border-border bg-surface p-3 text-sm md:grid-cols-[1fr_auto]">
              <div>
                <p className="font-medium">
                  {p.user.fullName} · {formatMoney(p.amount)}{" "}
                  <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${p.status === "PAID" ? "bg-brand/15 text-brand" : "border border-border"}`}>{PAYOUT_LABELS[p.status]}</span>
                </p>
                <p className="text-xs text-muted">
                  {p.staff.session.title} · {STAFF_ROLE_LABELS[p.staff.role]} · {formatMinutes(p.minutes)} × {formatMoney(p.hourlyRate)}/sa
                  {p.paidAt ? ` · Ödeme ${formatDate(p.paidAt)} (${p.paymentNote})` : ""}
                </p>
                {p.adjustments.length > 0 && (
                  <ul className="mt-1 text-xs text-muted">
                    {p.adjustments.map((a) => (
                      <li key={a.id}>
                        {formatDateTime(a.createdAt)} {a.actor.fullName}: {a.fromMinutes} → {a.toMinutes} dk ({formatMoney(a.fromAmount)} → {formatMoney(a.toAmount)}) — {a.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <PayoutActions eventId={id} payoutId={p.id} status={p.status} minutes={p.minutes} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="kisiler" className="space-y-3">
        <h2 id="kisiler" className="text-lg font-semibold">Kişi bazında toplamlar</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left">
              <tr>
                <th scope="col" className="p-2">Görevli</th>
                <th scope="col" className="p-2 text-right">Süre</th>
                <th scope="col" className="p-2 text-right">Bekliyor</th>
                <th scope="col" className="p-2 text-right">Onaylı</th>
                <th scope="col" className="p-2 text-right">Ödendi</th>
                <th scope="col" className="p-2 text-right">Toplam</th>
              </tr>
            </thead>
            <tbody>
              {overview.people.map((p) => (
                <tr key={p.userId} className="border-t border-border">
                  <td className="p-2">{p.fullName}</td>
                  <td className="p-2 text-right">{formatMinutes(p.minutes)}</td>
                  <td className="p-2 text-right">{formatMoney(p.pending)}</td>
                  <td className="p-2 text-right">{formatMoney(p.approved)}</td>
                  <td className="p-2 text-right">{formatMoney(p.paid)}</td>
                  <td className="p-2 text-right font-medium">{formatMoney(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
