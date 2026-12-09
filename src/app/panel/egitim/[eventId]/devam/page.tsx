import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getMyAttendance } from "@/server/modules/training/attendance.service";
import { formatDateTime } from "@/lib/format";
import { ATTENDANCE_LABELS, ATTENDANCE_STYLES } from "../../labels";

export const metadata: Metadata = { title: "Devam durumum" };

/** Öğrencinin kendi yoklama durumu ve devam oranı. Yalnızca kendi kayıtları sorgulanır. */
export default async function MyAttendancePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const { summary, minRatePercent, sessions } = await orNotFound(getMyAttendance(actor, eventId));

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="ozet"
        className={`rounded-xl border p-4 ${summary.meetsRequirement ? "border-border bg-surface" : "border-danger bg-danger/5"}`}
      >
        <h2 id="ozet" className="text-lg font-semibold">Devam oranı</h2>
        <p className="text-3xl font-bold">{summary.ratePercent === null ? "—" : `%${summary.ratePercent.toString().replace(".", ",")}`}</p>
        <p className="text-sm text-muted">
          Gerekli: en az %{minRatePercent} · Katıldı {summary.present} · Geç {summary.late} · Mazeretli {summary.excused} · Gelmedi {summary.absent}
        </p>
        {!summary.meetsRequirement && (
          <p role="alert" className="mt-2 text-sm text-danger">
            Devam koşulunu şu an karşılamıyorsunuz. Kalan eğitimlere katılarak oranınızı yükseltebilirsiniz.
          </p>
        )}
      </section>

      <section aria-labelledby="oturumlar">
        <h2 id="oturumlar" className="mb-2 text-lg font-semibold">Eğitimler</h2>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div>
                <Link href={`/panel/egitim/${eventId}/${s.id}`} className="font-medium hover:text-brand">{s.title}</Link>
                <p className="text-xs text-muted">{formatDateTime(s.startsAt)}</p>
              </div>
              {s.status === "CANCELLED" ? (
                <span className="text-xs text-muted">İptal edildi</span>
              ) : s.myStatus ? (
                <span className={`rounded-full px-2 py-0.5 text-xs ${ATTENDANCE_STYLES[s.myStatus]}`}>{ATTENDANCE_LABELS[s.myStatus]}</span>
              ) : (
                <span className="text-xs text-muted">Henüz yapılmadı</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
