"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { addMaterialAction, answerQuestionAction, askQuestionAction, feedbackAction, reportMinutesAction } from "./actions";
import { inputClass } from "./labels";

type Ids = { eventId: string; sessionId: string };

export function MaterialForm({ ids, maxMb }: { ids: Ids; maxMb: number }) {
  const [kind, setKind] = useState<"NOTE" | "FILE" | "LINK">("FILE");
  return (
    <ActionForm action={addMaterialAction} hidden={ids} submitLabel="Materyal ekle" successText="Eklendi.">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Tür</span>
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputClass}>
            <option value="FILE">Dosya (PDF, slayt, kaynak kod)</option>
            <option value="LINK">Bağlantı / video</option>
            <option value="NOTE">Not</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Başlık</span>
          <input name="title" required maxLength={150} className={inputClass} />
        </label>
      </div>
      {kind === "FILE" && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Dosya</span>
          <input name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.zip,.pptx,.docx" className="block text-sm" />
          <span className="block text-xs text-muted">PDF, görsel veya ZIP (kaynak kod, pptx/docx); en fazla {maxMb} MB. Dosya içeriği doğrulanır.</span>
        </label>
      )}
      {kind === "LINK" && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Adres</span>
          <input name="url" type="url" required placeholder="https://" className={inputClass} />
        </label>
      )}
      {kind === "NOTE" && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Not</span>
          <textarea name="body" required rows={4} maxLength={10000} className={inputClass} />
        </label>
      )}
    </ActionForm>
  );
}

export function AskQuestionForm({ ids }: { ids: Ids }) {
  return (
    <ActionForm action={askQuestionAction} hidden={ids} submitLabel="Soru sor" successText="Sorunuz iletildi.">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Sorunuz</span>
        <textarea name="body" required minLength={5} maxLength={2000} rows={3} className={inputClass} />
      </label>
    </ActionForm>
  );
}

export function AnswerForm({ ids, questionId, current }: { ids: Ids; questionId: string; current?: string | null }) {
  return (
    <ActionForm action={answerQuestionAction} hidden={{ ...ids, questionId }} submitLabel={current ? "Cevabı güncelle" : "Cevapla"} variant="secondary">
      <label className="block text-sm">
        <span className="sr-only">Cevap</span>
        <textarea name="answer" required rows={2} maxLength={4000} defaultValue={current ?? ""} className={inputClass} />
      </label>
    </ActionForm>
  );
}

export function FeedbackForm({ ids }: { ids: Ids }) {
  return (
    <ActionForm action={feedbackAction} hidden={ids} submitLabel="Değerlendirmeyi gönder">
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Puanınız</legend>
        <div className="flex gap-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex items-center gap-1">
              <input type="radio" name="rating" value={n} required /> {n}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Yorum (isteğe bağlı, eğitmene isimsiz gösterilir)</span>
        <textarea name="comment" rows={2} maxLength={2000} className={inputClass} />
      </label>
    </ActionForm>
  );
}

export function ReportMinutesForm({ ids, planned, reported }: { ids: Ids; planned: number; reported: number | null }) {
  return (
    <ActionForm action={reportMinutesAction} hidden={ids} submitLabel="Süreyi bildir" successText="Bildirildi." variant="secondary">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Gerçekleşen süre (dakika)</span>
        <input name="minutes" type="number" min={0} max={1440} required defaultValue={reported ?? planned} className={`${inputClass} max-w-40`} />
        <span className="block text-xs text-muted">Planlanan: {planned} dk. Organizatör onayladıktan sonra değiştirilemez.</span>
      </label>
    </ActionForm>
  );
}
