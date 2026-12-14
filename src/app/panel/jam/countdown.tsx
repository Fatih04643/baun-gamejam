"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** Sunucu saatine göre başlatılan geri sayım (istemci saati yanlış olsa da sapma olmaz). */
export function Countdown({ target, serverNow, label }: { target: string; serverNow: string; label: string }) {
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(t);
  }, [offset]);
  const left = new Date(target).getTime() - now;
  const p = parts(left);
  return (
    <div role="timer" aria-live="off" className="rounded-xl border border-border bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      {left > 0 ? (
        <p className="font-mono text-3xl font-semibold tabular-nums">
          {p.d > 0 && <span>{p.d}g </span>}
          {String(p.h).padStart(2, "0")}:{String(p.m).padStart(2, "0")}:{String(p.s).padStart(2, "0")}
        </p>
      ) : (
        <p className="text-xl font-semibold">Süre doldu</p>
      )}
    </div>
  );
}
