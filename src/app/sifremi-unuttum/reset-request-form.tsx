"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, fieldErrors, useKeepValuesSubmit } from "@/components/form";
import { requestPasswordResetAction } from "@/app/giris/actions";

export function ResetRequestForm() {
  const [state, formAction, pending] = useActionState(requestPasswordResetAction, null);
  const onSubmit = useKeepValuesSubmit(formAction);

  if (state?.ok) {
    return (
      <p role="status" className="rounded-md bg-brand/10 p-3 text-sm">
        Bu e-postaya ait aktif bir hesap varsa sıfırlama bağlantısı gönderildi.
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError state={state} />
      <Field name="email" label="E-posta" type="email" autoComplete="email" errors={fieldErrors(state, "email")} />
      <SubmitButton pending={pending}>Bağlantı gönder</SubmitButton>
    </form>
  );
}
