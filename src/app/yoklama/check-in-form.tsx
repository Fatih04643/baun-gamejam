"use client";

import { useActionState } from "react";
import { checkInAction } from "@/app/panel/egitim/actions";

export function CheckInForm({ code }: { code: string }) {
  const [state, formAction, pending] = useActionState(checkInAction, null);
  if (state?.ok) {
    return (
      <p role="status" className="rounded-xl border border-brand bg-brand/10 p-4 text-lg">
        ✓ “{state.data.sessionTitle}” yoklamanız alındı{state.data.status === "LATE" ? " (geç katılım)" : ""}.
      </p>
    );
  }
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="k" value={code} />
      <button type="submit" disabled={pending} className="w-full rounded-xl bg-brand px-4 py-4 text-lg font-semibold text-brand-contrast disabled:opacity-60">
        {pending ? "Kaydediliyor…" : "Buradayım"}
      </button>
      {state && !state.ok && <p role="alert" className="text-danger">{state.error.message}</p>}
    </form>
  );
}
