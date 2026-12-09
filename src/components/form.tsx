"use client";

import { useTransition } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/server/action";

/**
 * React 19, `<form action={...}>` ile gönderilen formu işlem bitince sıfırlar; doğrulama hatasında
 * kullanıcının girdiği değerler kaybolur. Bu işleyici gönderimi elle yapar, böylece değerler korunur.
 */
export function useKeepValuesSubmit(formAction: (formData: FormData) => void, confirmText?: string) {
  const [, startTransition] = useTransition();
  return (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (confirmText && !window.confirm(confirmText)) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };
}

/** Erişilebilir form alanı: etiket, hata mesajı ve aria-describedby bağlantısı. */
export function Field({
  name,
  label,
  type = "text",
  errors,
  hint,
  ...rest
}: {
  name: string;
  label: string;
  type?: string;
  errors?: string[];
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const errorId = `${name}-hata`;
  const hintId = `${name}-ipucu`;
  return (
    <div className="space-y-1">
      <label htmlFor={name} className="block text-sm font-medium">{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[errors?.length ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
        className="w-full rounded-md border border-border bg-surface px-3 py-2 aria-[invalid]:border-danger"
        {...rest}
      />
      {hint && <p id={hintId} className="text-xs text-muted">{hint}</p>}
      {errors?.length ? <p id={errorId} className="text-sm text-danger">{errors[0]}</p> : null}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingText = "Gönderiliyor…",
  pending: pendingProp,
}: {
  children: React.ReactNode;
  pendingText?: string;
  /** useKeepValuesSubmit ile gönderilen formlarda useActionState'in pending değeri verilir. */
  pending?: boolean;
}) {
  const status = useFormStatus();
  const pending = pendingProp ?? status.pending;
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-brand px-4 py-2 font-medium text-brand-contrast disabled:opacity-60"
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function FormError({ state }: { state: ActionResult<unknown> | null }) {
  if (!state || state.ok) return null;
  return (
    <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
      {state.error.message}
    </p>
  );
}

export function fieldErrors(state: ActionResult<unknown> | null, name: string): string[] | undefined {
  return state && !state.ok ? state.error.fieldErrors?.[name] : undefined;
}
