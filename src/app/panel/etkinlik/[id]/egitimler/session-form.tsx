"use client";

import { ActionForm } from "@/components/action-form";
import { cancelSessionAction, createSessionAction, updateSessionAction } from "@/app/panel/egitim/actions";
import { inputClass, STAFF_ROLE_LABELS } from "@/app/panel/egitim/labels";

type Staff = { userId: string; fullName: string; role: "INSTRUCTOR" | "ASSISTANT" };

export type SessionDefaults = {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  staff: string[];
};

/** Eğitim oluşturma/düzenleme formu. Saatler İstanbul saatiyle girilir. */
export function SessionForm({ eventId, staff, defaults }: { eventId: string; staff: Staff[]; defaults?: SessionDefaults }) {
  const prefix = defaults?.id ?? "yeni";
  return (
    <ActionForm
      action={defaults ? updateSessionAction : createSessionAction}
      hidden={defaults ? { eventId, sessionId: defaults.id } : { eventId }}
      submitLabel={defaults ? "Kaydet" : "Eğitim ekle"}
      successText={defaults ? "Kaydedildi. Saat/konum değiştiyse katılımcılara bildirim gönderildi." : "Eğitim eklendi."}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Başlık</span>
          <input name="title" required minLength={3} maxLength={150} defaultValue={defaults?.title} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Başlangıç</span>
          <input name="startsAt" type="datetime-local" required defaultValue={defaults?.startsAt} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Bitiş</span>
          <input name="endsAt" type="datetime-local" required defaultValue={defaults?.endsAt} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Konum</span>
          <input name="location" required maxLength={200} defaultValue={defaults?.location} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Açıklama</span>
          <textarea name="description" rows={3} maxLength={4000} defaultValue={defaults?.description} className={inputClass} />
        </label>
      </div>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Görevliler</legend>
        {staff.length === 0 && <p className="text-muted">Etkinlikte eğitmen veya yardımcı eğitmen rolü atanmış kimse yok.</p>}
        <div className="flex flex-wrap gap-3">
          {staff.map((s) => (
            <label key={`${prefix}-${s.userId}`} className="flex items-center gap-1.5">
              <input type="checkbox" name="staff" value={`${s.userId}:${s.role}`} defaultChecked={defaults?.staff.includes(s.userId)} />
              {s.fullName} <span className="text-muted">({STAFF_ROLE_LABELS[s.role]})</span>
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}

export function CancelSessionForm({ eventId, sessionId }: { eventId: string; sessionId: string }) {
  return (
    <ActionForm
      action={cancelSessionAction}
      hidden={{ eventId, sessionId }}
      submitLabel="Eğitimi iptal et"
      variant="danger"
      confirmText="Eğitim iptal edilecek ve tüm katılımcılara bildirim gidecek. Emin misiniz?"
    >
      <label className="block space-y-1 text-sm">
        <span className="font-medium">İptal gerekçesi</span>
        <input name="reason" required minLength={5} maxLength={500} className={inputClass} />
      </label>
    </ActionForm>
  );
}
