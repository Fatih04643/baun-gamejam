"use client";

import { useActionState } from "react";
import { FormError } from "@/components/form";
import { demoLoginAction } from "./actions";

export function DemoLogin({ accounts }: { accounts: Array<{ role: string; label: string; hint: string }> }) {
  const [state, formAction, pending] = useActionState(demoLoginAction, null);

  return (
    <section aria-labelledby="demo-baslik" className="space-y-3 border-t border-border pt-5">
      <div>
        <h2 id="demo-baslik" className="text-sm font-semibold">Demo hesapla gir</h2>
        <p className="text-sm text-muted">Şifre gerekmez, birine tıklayın. Gerçek kişisel bilgi girmeyin.</p>
      </div>
      <FormError state={state} />
      <form action={formAction} className="space-y-2">
        {accounts.map((a) => (
          <button
            key={a.role}
            type="submit"
            name="role"
            value={a.role}
            disabled={pending}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-left text-sm hover:border-brand disabled:opacity-60"
          >
            <span className="font-medium">{a.label}</span>
            <span className="text-muted">{a.hint}</span>
          </button>
        ))}
      </form>
    </section>
  );
}
