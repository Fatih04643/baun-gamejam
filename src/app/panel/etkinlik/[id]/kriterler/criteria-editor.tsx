"use client";

import { useActionState, useState } from "react";
import { FormError, SubmitButton, useKeepValuesSubmit } from "@/components/form";
import { updateCriteriaAction } from "../actions";

interface Criterion {
  key: string;
  name: string;
  weight: number;
  minScore: number;
  maxScore: number;
}

const cell = "w-full rounded-md border border-border bg-surface px-2 py-1.5 text-sm";

export function CriteriaEditor({ eventId, initial, editable }: { eventId: string; initial: Criterion[]; editable: boolean }) {
  const [state, formAction, pending] = useActionState(updateCriteriaAction, null);
  const onSubmit = useKeepValuesSubmit(formAction);
  const [rows, setRows] = useState(initial.map((c, i) => ({ ...c, rowId: i })));
  const [nextId, setNextId] = useState(initial.length);
  const total = rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);

  const update = (rowId: number, patch: Partial<Criterion>) =>
    setRows((rs) => rs.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-border bg-surface p-5">
      <h3 className="font-medium">Değerlendirme kriterleri</h3>
      <FormError state={state} />
      {state?.ok && <p role="status" className="text-sm text-brand">Kriterler kaydedildi.</p>}
      <input type="hidden" name="eventId" value={eventId} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-1 pr-2 font-medium">Anahtar</th>
              <th scope="col" className="py-1 pr-2 font-medium">Ad</th>
              <th scope="col" className="w-24 py-1 pr-2 font-medium">Ağırlık %</th>
              <th scope="col" className="w-20 py-1 pr-2 font-medium">En az</th>
              <th scope="col" className="w-20 py-1 pr-2 font-medium">En çok</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rowId}>
                <td className="py-1 pr-2"><input name="key" value={r.key} onChange={(e) => update(r.rowId, { key: e.target.value })} disabled={!editable} className={cell} aria-label="Anahtar" /></td>
                <td className="py-1 pr-2"><input name="name" value={r.name} onChange={(e) => update(r.rowId, { name: e.target.value })} disabled={!editable} className={cell} aria-label="Ad" /></td>
                <td className="py-1 pr-2"><input name="weight" type="number" step="0.5" value={r.weight} onChange={(e) => update(r.rowId, { weight: Number(e.target.value) })} disabled={!editable} className={cell} aria-label="Ağırlık" /></td>
                <td className="py-1 pr-2"><input name="minScore" type="number" value={r.minScore} onChange={(e) => update(r.rowId, { minScore: Number(e.target.value) })} disabled={!editable} className={cell} aria-label="En düşük puan" /></td>
                <td className="py-1 pr-2"><input name="maxScore" type="number" value={r.maxScore} onChange={(e) => update(r.rowId, { maxScore: Number(e.target.value) })} disabled={!editable} className={cell} aria-label="En yüksek puan" /></td>
                <td className="py-1">
                  {editable && rows.length > 1 && (
                    <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.rowId !== r.rowId))} className="text-sm text-danger" aria-label={`${r.name} kriterini kaldır`}>Kaldır</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`text-sm ${total === 100 ? "text-muted" : "text-danger"}`}>Toplam ağırlık: %{total} {total !== 100 && "(100 olmalı)"}</p>
      {editable ? (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setRows((rs) => [...rs, { key: "", name: "", weight: 0, minScore: 0, maxScore: 10, rowId: nextId }]);
              setNextId((n) => n + 1);
            }}
            className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-brand"
          >
            Kriter ekle
          </button>
          <div className="w-40"><SubmitButton pending={pending} pendingText="Kaydediliyor…">Kaydet</SubmitButton></div>
        </div>
      ) : (
        <p className="text-sm text-muted">Sonuçlar açıklandıktan sonra veya yetkiniz yoksa kriterler değiştirilemez.</p>
      )}
    </form>
  );
}
