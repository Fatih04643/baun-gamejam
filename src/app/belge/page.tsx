import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Belge doğrulama" };

/** Belge numarasıyla doğrulama formu (QR kod doğrudan /belge/<numara> adresine gider). */
export default async function VerifyFormPage({ searchParams }: { searchParams: Promise<{ no?: string }> }) {
  const { no } = await searchParams;
  if (no && /^[A-Za-z0-9-]{10,40}$/.test(no.trim())) redirect(`/belge/${encodeURIComponent(no.trim().toUpperCase())}`);
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Belge doğrulama</h1>
      <p className="text-sm text-muted">Belgenin üzerindeki numarayı girin veya QR kodu okutun.</p>
      <form method="get" className="flex gap-2">
        <label htmlFor="no" className="sr-only">Belge numarası</label>
        <input id="no" name="no" required placeholder="BGJ-2026-XXXX-XXXX-XXXX" className="flex-1 rounded-md border border-border bg-surface px-3 py-2 font-mono uppercase" />
        <button type="submit" className="rounded-md bg-brand px-4 py-2 font-medium text-brand-contrast">Doğrula</button>
      </form>
    </div>
  );
}
