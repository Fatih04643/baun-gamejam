"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, fieldErrors, useKeepValuesSubmit } from "@/components/form";
import { createEventAction } from "@/app/panel/actions";

export function NewEventForm({ defaultYear }: { defaultYear: number }) {
  const [state, formAction, pending] = useActionState(createEventAction, null);
  const onSubmit = useKeepValuesSubmit(formAction);

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-xl border border-border bg-surface p-6" noValidate>
      <FormError state={state} />
      <Field name="name" label="Etkinlik adı" required errors={fieldErrors(state, "name")} />
      <Field name="year" label="Yıl" type="number" defaultValue={defaultYear} required errors={fieldErrors(state, "year")} />
      <div className="space-y-1">
        <label htmlFor="description" className="block text-sm font-medium">Açıklama</label>
        <textarea
          id="description"
          name="description"
          rows={4}
          required
          className="w-full rounded-md border border-border bg-surface px-3 py-2"
          aria-invalid={fieldErrors(state, "description") ? true : undefined}
        />
        {fieldErrors(state, "description") && (
          <p className="text-sm text-danger">{fieldErrors(state, "description")?.[0]}</p>
        )}
      </div>
      <Field name="location" label="Konum" errors={fieldErrors(state, "location")} />
      <Field name="contactEmail" label="İletişim e-postası" type="email" errors={fieldErrors(state, "contactEmail")} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Kontenjanlar</legend>
        <Field name="programmerSeats" label="Programcı (asil)" type="number" min={0} defaultValue={16} />
        <Field name="programmerWaitlist" label="Programcı (yedek)" type="number" min={0} defaultValue={8} />
        <Field name="designerSeats" label="Tasarımcı (asil)" type="number" min={0} defaultValue={8} />
        <Field name="designerWaitlist" label="Tasarımcı (yedek)" type="number" min={0} defaultValue={4} />
      </fieldset>

      <p className="text-xs text-muted">
        Etkinlik taslak olarak oluşturulur. Takvim, tema, form alanları ve değerlendirme kriterleri sonradan düzenlenebilir.
      </p>
      <SubmitButton pending={pending} pendingText="Oluşturuluyor…">Taslak oluştur</SubmitButton>
    </form>
  );
}
