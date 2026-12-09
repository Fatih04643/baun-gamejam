"use client";

import { ActionForm } from "@/components/action-form";
import { approveMinutesAction, approvePayoutAction, correctPayoutAction, markPaidAction, setRateAction } from "@/app/panel/egitim/actions";
import { inputClass, STAFF_ROLE_LABELS } from "@/app/panel/egitim/labels";

type Option = { id: string; label: string };

export function RateForm({ eventId, people, sessions }: { eventId: string; people: Array<Option & { role: "INSTRUCTOR" | "ASSISTANT" }>; sessions: Option[] }) {
  return (
    <ActionForm action={setRateAction} hidden={{ eventId }} submitLabel="Tarifeyi kaydet" successText="Kaydedildi. Ödeme bekleyen hakedişler yeniden hesaplandı.">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Rol</span>
          <select name="role" className={inputClass}>
            <option value="INSTRUCTOR">{STAFF_ROLE_LABELS.INSTRUCTOR}</option>
            <option value="ASSISTANT">{STAFF_ROLE_LABELS.ASSISTANT}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Kişi</span>
          <select name="userId" className={inputClass}>
            <option value="">Rol varsayılanı (herkes)</option>
            {people.map((p) => (
              <option key={`${p.id}-${p.role}`} value={p.id}>{p.label} ({STAFF_ROLE_LABELS[p.role]})</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Eğitim</span>
          <select name="sessionId" className={inputClass}>
            <option value="">Tüm eğitimler</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Saatlik ücret (₺)</span>
          <input name="hourlyRate" inputMode="decimal" required pattern="[0-9]+([.,][0-9]{1,2})?" className={inputClass} />
        </label>
      </div>
      <p className="text-xs text-muted">Öncelik: kişi+eğitim &gt; kişi &gt; eğitim &gt; rol varsayılanı. Onaylanmış ve ödenmiş hakedişler tarife değişikliğinden etkilenmez.</p>
    </ActionForm>
  );
}

export function ApproveMinutesForm({ eventId, sessionId, staffUserId, suggested }: { eventId: string; sessionId: string; staffUserId: string; suggested: number }) {
  return (
    <ActionForm action={approveMinutesAction} hidden={{ eventId, sessionId, staffUserId }} submitLabel="Süreyi onayla" className="flex flex-wrap items-end gap-2 space-y-0">
      <label className="text-sm">
        <span className="sr-only">Onaylanan süre (dk)</span>
        <input name="minutes" type="number" min={0} max={1440} required defaultValue={suggested} className={`${inputClass} w-24`} />
      </label>
    </ActionForm>
  );
}

export function PayoutActions({ eventId, payoutId, status, minutes }: { eventId: string; payoutId: string; status: "PENDING" | "APPROVED" | "PAID"; minutes: number }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-2">
      {status === "PENDING" && (
        <ActionForm
          action={approvePayoutAction}
          hidden={{ eventId, payoutId }}
          submitLabel="Hakedişi onayla"
          confirmText="Onaylanan hakediş tutarı kesinleşir; sonraki tarife değişiklikleri etkilemez."
        />
      )}
      {status === "APPROVED" && (
        <ActionForm action={markPaidAction} hidden={{ eventId, payoutId }} submitLabel="Ödendi olarak işaretle" className="flex flex-wrap items-end gap-2 space-y-0">
          <label className="text-sm">
            <span className="sr-only">Ödeme tarihi</span>
            <input name="paidAt" type="date" required defaultValue={today} max={today} className={inputClass} />
          </label>
          <label className="text-sm">
            <span className="sr-only">Ödeme açıklaması</span>
            <input name="note" required minLength={3} maxLength={500} placeholder="Ödeme açıklaması (ör. dekont no)" className={inputClass} />
          </label>
        </ActionForm>
      )}
      {status !== "PAID" && (
        <details>
          <summary className="cursor-pointer text-xs text-muted">Süre düzelt</summary>
          <ActionForm action={correctPayoutAction} hidden={{ eventId, payoutId }} submitLabel="Düzeltmeyi kaydet" variant="secondary" className="mt-2">
            <label className="block text-sm">
              <span className="font-medium">Yeni süre (dk)</span>
              <input name="minutes" type="number" min={0} max={1440} required defaultValue={minutes} className={`${inputClass} w-28`} />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Gerekçe</span>
              <input name="reason" required minLength={10} maxLength={1000} className={inputClass} />
            </label>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
