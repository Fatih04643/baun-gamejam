"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/server/action";
import { useKeepValuesSubmit } from "./form";

type Action<T> = (prev: ActionResult<T> | null, formData: FormData) => Promise<ActionResult<T>>;

/**
 * Server Action'ı çağıran küçük form: bekleme durumu, hata/başarı mesajı ve
 * isteğe bağlı kritik işlem onayı (window.confirm) içerir.
 */
export function ActionForm<T>({
  action,
  children,
  hidden,
  submitLabel,
  pendingLabel = "İşleniyor…",
  confirmText,
  successText,
  variant = "primary",
  className = "",
}: {
  action: Action<T>;
  children?: React.ReactNode;
  hidden?: Record<string, string>;
  submitLabel: string;
  pendingLabel?: string;
  confirmText?: string;
  successText?: string;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const onSubmit = useKeepValuesSubmit(formAction, confirmText);
  const styles = {
    primary: "bg-brand text-brand-contrast",
    secondary: "border border-border hover:border-brand",
    danger: "border border-danger text-danger hover:bg-danger/10",
  }[variant];

  return (
    <form onSubmit={onSubmit} className={`space-y-3 ${className}`}>
      {hidden && Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${styles}`}>
          {pending ? pendingLabel : submitLabel}
        </button>
        {state && !state.ok && (
          <span role="alert" className="text-sm text-danger">{state.error.message}</span>
        )}
        {state?.ok && successText && <span role="status" className="text-sm text-brand">{successText}</span>}
      </div>
      {state && !state.ok && state.error.fieldErrors && (
        <ul className="list-inside list-disc text-sm text-danger">
          {Object.entries(state.error.fieldErrors).map(([field, messages]) =>
            messages?.[0] ? <li key={field}>{messages[0]}</li> : null,
          )}
        </ul>
      )}
    </form>
  );
}
