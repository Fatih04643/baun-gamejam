"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/server/action";
import { Field, FormError, SubmitButton, fieldErrors, useKeepValuesSubmit } from "./form";

/** Aktivasyon ve şifre sıfırlama için ortak form (token + yeni şifre). */
export function SetPasswordForm({
  token,
  action,
  submitLabel,
}: {
  token: string;
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const onSubmit = useKeepValuesSubmit(formAction);

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError state={state} />
      <input type="hidden" name="token" value={token} />
      <Field
        name="newPassword"
        label="Yeni şifre"
        type="password"
        autoComplete="new-password"
        hint="En az 12 karakter. Uzun bir parola cümlesi önerilir."
        errors={fieldErrors(state, "newPassword")}
      />
      <Field
        name="confirmPassword"
        label="Yeni şifre (tekrar)"
        type="password"
        autoComplete="new-password"
        errors={fieldErrors(state, "confirmPassword")}
      />
      <SubmitButton pending={pending} pendingText="Kaydediliyor…">{submitLabel}</SubmitButton>
    </form>
  );
}
