"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, fieldErrors, useKeepValuesSubmit } from "@/components/form";
import { requestVerificationAction } from "./actions";

export function EmailRequestForm({ slug, domain }: { slug: string; domain: string }) {
  const [state, formAction, pending] = useActionState(requestVerificationAction, null);
  const onSubmit = useKeepValuesSubmit(formAction);

  if (state?.ok) {
    return (
      <div role="status" className="rounded-lg border border-brand/40 bg-brand/10 p-4 text-sm">
        <p className="font-medium">E-postanızı kontrol edin.</p>
        <p className="mt-1 text-muted">
          Bu adres için başvuru yapılabiliyorsa veya kayıtlı bir başvurunuz varsa 30 dakika geçerli bir doğrulama
          bağlantısı gönderdik. Bağlantı tek kullanımlıktır.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError state={state} />
      <input type="hidden" name="slug" value={slug} />
      <Field
        name="email"
        label="Üniversite e-postanız"
        type="email"
        autoComplete="email"
        placeholder={`ogrencino@${domain}`}
        hint={`Yalnızca @${domain} adresleri kabul edilir. Başvurunuzu bu adresle takip edeceksiniz.`}
        errors={fieldErrors(state, "email")}
      />
      <SubmitButton pending={pending} pendingText="Gönderiliyor…">Doğrulama bağlantısı gönder</SubmitButton>
    </form>
  );
}
