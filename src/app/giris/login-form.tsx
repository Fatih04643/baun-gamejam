"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, fieldErrors } from "@/components/form";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(loginAction, null);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormError state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field name="email" label="E-posta" type="email" autoComplete="email" required errors={fieldErrors(state, "email")} />
      <Field
        name="password"
        label="Şifre"
        type="password"
        autoComplete="current-password"
        required
        errors={fieldErrors(state, "password")}
      />
      <SubmitButton pendingText="Giriş yapılıyor…">Giriş yap</SubmitButton>
    </form>
  );
}
