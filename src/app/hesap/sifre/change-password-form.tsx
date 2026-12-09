"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, fieldErrors } from "@/components/form";
import { changePasswordAction } from "@/app/giris/actions";

export function ChangePasswordForm() {
  const [state, formAction] = useActionState(changePasswordAction, null);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormError state={state} />
      <Field
        name="currentPassword"
        label="Mevcut şifre"
        type="password"
        autoComplete="current-password"
        errors={fieldErrors(state, "currentPassword")}
      />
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
      <SubmitButton pendingText="Kaydediliyor…">Şifreyi değiştir</SubmitButton>
    </form>
  );
}
