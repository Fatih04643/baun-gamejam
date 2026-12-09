"use client";

import { useActionState } from "react";
import { changeEventStatusAction } from "./actions";

const LABELS = { PUBLISHED: "Yayınla", ARCHIVED: "Arşivle", DRAFT: "Taslağa al" } as const;
const CONFIRM = {
  PUBLISHED: "Etkinlik herkese açık olarak yayınlanacak. Emin misiniz?",
  ARCHIVED: "Arşivlenen etkinlik bir daha değiştirilemez. Emin misiniz?",
  DRAFT: "Etkinlik yayından kaldırılacak. Emin misiniz?",
} as const;

export function StatusButton({ eventId, to }: { eventId: string; to: keyof typeof LABELS }) {
  const [state, formAction, pending] = useActionState(changeEventStatusAction, null);

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        // Kritik işlem onayı
        if (!window.confirm(CONFIRM[to])) e.preventDefault();
      }}
      className="inline-flex flex-col items-end gap-1"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="status" value={to} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-border px-2.5 py-1 text-xs hover:border-brand disabled:opacity-60"
      >
        {pending ? "…" : LABELS[to]}
      </button>
      {state && !state.ok && <span role="alert" className="max-w-56 text-right text-xs text-danger">{state.error.message}</span>}
    </form>
  );
}
