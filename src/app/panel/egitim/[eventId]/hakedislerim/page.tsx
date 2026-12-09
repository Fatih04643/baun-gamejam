import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listMyPayouts } from "@/server/modules/training/fees.service";
import { formatDate, formatDateTime, formatMinutes, formatMoney } from "@/lib/format";
import { PAYOUT_LABELS, STAFF_ROLE_LABELS } from "../../labels";

export const metadata: Metadata = { title: "Hakedişlerim" };

/** Eğitmen/yardımcı eğitmen kendi ücretlerini görür; sorgu oturumdaki kullanıcıyla sınırlıdır. */
export default async function MyPayoutsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const { payouts, assignments, totals } = await orNotFound(listMyPayouts(actor, eventId));
  const awaiting = assignments.filter((a) => !a.payout && a.session.status !== "CANCELLED");

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["Toplam", totals.amount],
          ["Ödeme bekliyor", totals.pending],
          ["Onaylandı", totals.approved],
          ["Ödendi", totals.paid],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border border-border bg-surface p-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-lg font-semibold">{formatMoney(value as number)}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="hakedisler" className="space-y-2">
        <h2 id="hakedisler" className="text-lg font-semibold">Hakedişler</h2>
        {payouts.length === 0 && <p className="text-sm text-muted">Henüz onaylanmış süreniz yok.</p>}
        <ul className="space-y-2">
          {payouts.map((p) => (
            <li key={p.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-medium">{p.staff.session.title}</p>
                  <p className="text-xs text-muted">
                    {formatDateTime(p.staff.session.startsAt)} · {STAFF_ROLE_LABELS[p.staff.role]}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatMoney(p.amount)}</p>
                  <p className="text-xs">{PAYOUT_LABELS[p.status]}</p>
                </div>
              </div>
              <p className="mt-1 text-xs text-muted">
                Planlanan {formatMinutes(p.staff.session.plannedMinutes)} · Onaylanan {formatMinutes(p.minutes)} · Saatlik {formatMoney(p.hourlyRate)}
                {p.paidAt ? ` · Ödeme: ${formatDate(p.paidAt)}` : ""}
                {p.paymentNote ? ` (${p.paymentNote})` : ""}
              </p>
              {p.adjustments.length > 0 && (
                <ul className="mt-1 text-xs text-muted">
                  {p.adjustments.map((a) => (
                    <li key={a.id}>
                      Düzeltme {formatDateTime(a.createdAt)}: {a.fromMinutes} → {a.toMinutes} dk, {formatMoney(a.fromAmount)} → {formatMoney(a.toAmount)} — {a.reason}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>

      {awaiting.length > 0 && (
        <section aria-labelledby="bekleyen" className="space-y-2">
          <h2 id="bekleyen" className="text-lg font-semibold">Süre onayı bekleyen görevler</h2>
          <ul className="space-y-1 text-sm">
            {awaiting.map((a) => (
              <li key={a.id}>
                {a.session.title} · {formatDateTime(a.session.startsAt)} ·{" "}
                {a.reportedMinutes !== null ? `bildirdiğiniz süre ${formatMinutes(a.reportedMinutes)}` : "süre bildirilmedi"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
