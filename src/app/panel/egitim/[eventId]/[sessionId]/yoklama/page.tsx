import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getSessionAttendance } from "@/server/modules/training/attendance.service";
import { formatDateTime, formatTime } from "@/lib/format";
import { CATEGORY_LABELS } from "@/app/panel/etkinlik/[id]/labels";
import { ATTENDANCE_LABELS, ATTENDANCE_STYLES } from "../../../labels";
import { QrPanel } from "./qr-panel";
import { AttendanceRowForm } from "./attendance-row";

export const metadata: Metadata = { title: "Yoklama" };

export default async function SessionAttendancePage({ params }: { params: Promise<{ eventId: string; sessionId: string }> }) {
  const { eventId, sessionId } = await params;
  if (!z.uuid().safeParse(sessionId).success) notFound();
  const actor = await getActor((await requirePageSession()).user);
  const { session, rows } = await orNotFound(getSessionAttendance(actor, eventId, sessionId));
  const counts = rows.reduce<Record<string, number>>((acc, r) => ((acc[r.status ?? "NONE"] = (acc[r.status ?? "NONE"] ?? 0) + 1), acc), {});

  return (
    <div className="space-y-6">
      <header>
        <Link href={`/panel/egitim/${eventId}/${sessionId}`} className="text-sm text-muted hover:text-brand">← {session.title}</Link>
        <h2 className="text-xl font-semibold">Yoklama</h2>
        <p className="text-sm text-muted">{formatDateTime(session.startsAt)} – {formatTime(session.endsAt)}</p>
        <p className="mt-1 text-sm">
          {Object.entries(ATTENDANCE_LABELS).map(([k, label]) => `${label}: ${counts[k] ?? 0}`).join(" · ")} · Kayıt yok: {counts.NONE ?? 0}
        </p>
      </header>

      {session.status !== "CANCELLED" && <QrPanel eventId={eventId} sessionId={sessionId} />}

      <section aria-labelledby="liste" className="space-y-2">
        <h3 id="liste" className="text-lg font-semibold">Katılımcı listesi ({rows.length})</h3>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left">
              <tr>
                <th scope="col" className="p-2">Katılımcı</th>
                <th scope="col" className="p-2">Durum</th>
                <th scope="col" className="p-2">İşlem</th>
                <th scope="col" className="p-2">Geçmiş</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId} className="border-t border-border align-top">
                  <td className="p-2">
                    {r.fullName}
                    <div className="text-xs text-muted">{r.category ? CATEGORY_LABELS[r.category] : ""}</div>
                  </td>
                  <td className="p-2">
                    {r.status ? (
                      <span className={`rounded-full px-2 py-0.5 text-xs ${ATTENDANCE_STYLES[r.status]}`}>{ATTENDANCE_LABELS[r.status]}</span>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                    {r.method && <div className="text-xs text-muted">{r.method === "QR" ? "QR" : "Manuel"}{r.checkedInAt ? ` · ${formatTime(r.checkedInAt)}` : ""}</div>}
                  </td>
                  <td className="p-2">
                    {session.status !== "CANCELLED" && <AttendanceRowForm eventId={eventId} sessionId={sessionId} userId={r.userId} current={r.status} />}
                  </td>
                  <td className="p-2 text-xs text-muted">
                    {r.history.length > 0 && (
                      <ul className="space-y-0.5">
                        {r.history.map((h, i) => (
                          <li key={i}>
                            {formatDateTime(h.createdAt)}: {h.fromStatus ? `${ATTENDANCE_LABELS[h.fromStatus]} → ` : ""}
                            {ATTENDANCE_LABELS[h.toStatus]} ({h.actor?.fullName ?? "—"}){h.reason ? ` — ${h.reason}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
