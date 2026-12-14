"use client";

import { useActionState, useTransition } from "react";
import type { ActionResult } from "@/server/action";

type Criterion = { id: string; name: string; description: string; minScore: number; maxScore: number; weight: number };
type Action = (prev: ActionResult<{ submitted: boolean }> | null, fd: FormData) => Promise<ActionResult<{ submitted: boolean }>>;

/** Taslak kaydet / gönder. Gönderilen değerlendirme kilitlenir (sunucu tarafında da). */
export function EvaluationForm({
  action,
  eventId,
  gameId,
  criteria,
  scores,
  feedback,
  locked,
}: {
  action: Action;
  eventId: string;
  gameId: string;
  criteria: Criterion[];
  scores: Record<string, number>;
  feedback: string;
  locked: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value === "submit" && !window.confirm("Değerlendirme gönderilsin mi? Gönderildikten sonra değiştiremezsiniz.")) return;
    const fd = new FormData(event.currentTarget, submitter);
    startTransition(() => formAction(fd));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="gameId" value={gameId} />
      <fieldset disabled={locked || pending} className="space-y-3">
        {criteria.map((c) => (
          <label key={c.id} className="block text-sm">
            <span className="font-medium">{c.name}</span> <span className="text-xs text-muted">({c.minScore}–{c.maxScore}, ağırlık %{c.weight})</span>
            {c.description && <span className="block text-xs text-muted">{c.description}</span>}
            <input
              type="number"
              name={`score:${c.id}`}
              min={c.minScore}
              max={c.maxScore}
              step={1}
              defaultValue={scores[c.id] ?? ""}
              className="mt-1 w-28 rounded-md border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>
        ))}
        <label className="block text-sm">
          <span className="font-medium">Takıma yazılı geri bildirim</span>
          <textarea name="feedback" defaultValue={feedback} rows={5} maxLength={5000} className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" />
        </label>
      </fieldset>
      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" name="intent" value="draft" disabled={pending} className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-brand disabled:opacity-60">Taslak kaydet</button>
          <button type="submit" name="intent" value="submit" disabled={pending} className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-brand-contrast disabled:opacity-60">Gönder</button>
          {state && !state.ok && <span role="alert" className="text-sm text-danger">{state.error.message}</span>}
          {state?.ok && <span role="status" className="text-sm text-brand">{state.data.submitted ? "Gönderildi." : "Taslak kaydedildi."}</span>}
        </div>
      )}
    </form>
  );
}
