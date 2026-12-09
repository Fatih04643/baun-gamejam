"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { markAttendanceAction } from "../../../actions";
import { ATTENDANCE_LABELS, inputClass } from "../../../labels";

type Status = keyof typeof ATTENDANCE_LABELS;

/** Manuel yoklama: var olan kaydı değiştirmek gerekçe ister (sunucuda da zorunlu). */
export function AttendanceRowForm({ eventId, sessionId, userId, current }: { eventId: string; sessionId: string; userId: string; current: Status | null }) {
  const [status, setStatus] = useState<Status>(current ?? "PRESENT");
  const needsReason = current !== null && status !== current;
  return (
    <ActionForm
      action={markAttendanceAction}
      hidden={{ eventId, sessionId, userId }}
      submitLabel={current ? "Değiştir" : "Kaydet"}
      variant="secondary"
      className="flex flex-wrap items-end gap-2 space-y-0"
    >
      <label className="text-sm">
        <span className="sr-only">Durum</span>
        <select name="status" value={status} onChange={(e) => setStatus(e.target.value as Status)} className={inputClass}>
          {Object.entries(ATTENDANCE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      {needsReason && (
        <label className="text-sm">
          <span className="sr-only">Değişiklik gerekçesi</span>
          <input name="reason" required minLength={5} maxLength={500} placeholder="Değişiklik gerekçesi" className={inputClass} />
        </label>
      )}
    </ActionForm>
  );
}
