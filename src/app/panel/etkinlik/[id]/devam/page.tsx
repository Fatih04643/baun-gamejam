import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getAttendanceReport } from "@/server/modules/training/attendance.service";
import { ActionForm } from "@/components/action-form";
import { formatDateTime } from "@/lib/format";
import { sendWarningsAction } from "@/app/panel/egitim/actions";
import { CATEGORY_LABELS } from "../labels";

export const metadata: Metadata = { title: "Devam raporu" };

export default async function AttendanceReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const report = await orNotFound(getAttendanceReport(actor, id));
  const rows = [...report.rows].sort((a, b) => Number(a.meetsRequirement) - Number(b.meetsRequirement) || (a.ratePercent ?? 101) - (b.ratePercent ?? 101));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted">
          Yapılmış {report.heldSessions} eğitim · Devam zorunluluğu %{report.minRatePercent} · Koşulu karşılamayan{" "}
          <strong className={report.failing ? "text-danger" : ""}>{report.failing}</strong> kişi
        </p>
        <ActionForm
          action={sendWarningsAction}
          hidden={{ eventId: id }}
          submitLabel="Devamsızlık uyarısı gönder"
          variant="secondary"
          confirmText="Koşulu karşılamayan katılımcılara uyarı e-postası gönderilecek (aynı kişiye 24 saatte en fazla bir kez)."
          successText="Uyarılar kuyruğa eklendi."
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left">
            <tr>
              <th scope="col" className="p-2">Katılımcı</th>
              <th scope="col" className="p-2">Kategori</th>
              <th scope="col" className="p-2 text-right">Oran</th>
              <th scope="col" className="p-2 text-right">Katıldı</th>
              <th scope="col" className="p-2 text-right">Geç</th>
              <th scope="col" className="p-2 text-right">Mazeretli</th>
              <th scope="col" className="p-2 text-right">Gelmedi</th>
              <th scope="col" className="p-2">Son uyarı</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className={`border-t border-border ${r.meetsRequirement ? "" : "bg-danger/5"}`}>
                <td className="p-2">{r.fullName}</td>
                <td className="p-2">{r.category ? CATEGORY_LABELS[r.category] : "—"}</td>
                <td className={`p-2 text-right font-medium ${r.meetsRequirement ? "" : "text-danger"}`}>
                  {r.ratePercent === null ? "—" : `%${r.ratePercent.toString().replace(".", ",")}`}
                </td>
                <td className="p-2 text-right">{r.present}</td>
                <td className="p-2 text-right">{r.late}</td>
                <td className="p-2 text-right">{r.excused}</td>
                <td className="p-2 text-right">{r.absent}</td>
                <td className="p-2 text-xs text-muted">{r.warnedAt ? formatDateTime(r.warnedAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
