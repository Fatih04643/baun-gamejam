"use client";

import { useEffect, useState } from "react";
import { issueQrAction } from "../../../actions";

/**
 * Ekrana yansıtılan süreli QR. Süresi dolmadan birkaç saniye önce otomatik yenilenir;
 * ekran fotoğrafıyla sonradan yoklama verilemez çünkü eski kod sunucuda reddedilir.
 */
export function QrPanel({ eventId, sessionId }: { eventId: string; sessionId: string }) {
  const [active, setActive] = useState(false);
  const [qr, setQr] = useState<{ image: string; expiresAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Tek zamanlayıcı: her saniye geri sayımı günceller, süre bitmeden 5 sn önce yeni kod ister.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let inFlight = false;
    let expiresAt = 0;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      const result = await issueQrAction(eventId, sessionId);
      inFlight = false;
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error.message);
        setActive(false);
        setQr(null);
        return;
      }
      expiresAt = Date.parse(result.data.expiresAt);
      setError(null);
      setQr({ image: result.data.image, expiresAt });
    };
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (expiresAt - t < 5000) void load();
    }, 1000);
    void load();
    return () => {
      cancelled = true;
      clearInterval(tick);
    };
  }, [active, eventId, sessionId]);

  const remaining = qr ? Math.max(0, Math.ceil((qr.expiresAt - now) / 1000)) : 0;

  return (
    <section aria-labelledby="qr-baslik" className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="qr-baslik" className="text-lg font-semibold">QR yoklama</h3>
        <button
          type="button"
          onClick={() => setActive((a) => !a)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${active ? "border border-border" : "bg-brand text-brand-contrast"}`}
        >
          {active ? "QR'ı kapat" : "QR'ı göster"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {active && qr && (
        <div className="flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL, optimize edilecek bir kaynak yok */}
          <img src={qr.image} alt="Yoklama QR kodu" width={360} height={360} className="rounded-lg bg-white p-2" />
          <p className="text-sm text-muted" aria-live="polite">Kod {remaining} sn içinde yenilenecek. Katılımcılar telefon kamerasıyla okutur.</p>
        </div>
      )}
    </section>
  );
}
