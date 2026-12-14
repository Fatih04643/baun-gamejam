import type { Metadata } from "next";
import Link from "next/link";
import { verifyCertificate } from "@/server/modules/certificates/certificates.service";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Belge doğrulama", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Herkese açık doğrulama. Yalnızca belgede zaten yazan bilgiler gösterilir. İptal edilmiş belge açıkça
 * GEÇERSİZ olarak işaretlenir (kabul testi 22); iptal gerekçesi gösterilmez.
 */
export default async function VerifyPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const cert = await verifyCertificate(decodeURIComponent(number));

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Belge doğrulama</h1>
      {!cert ? (
        <div role="alert" className="rounded-xl border border-danger bg-danger/10 p-5">
          <p className="font-semibold text-danger">Belge bulunamadı</p>
          <p className="text-sm">Bu numarayla düzenlenmiş bir belge yok. Numarayı kontrol edin.</p>
        </div>
      ) : cert.valid ? (
        <div role="status" className="space-y-2 rounded-xl border border-brand bg-brand/10 p-5">
          <p className="text-lg font-semibold text-brand">✓ Geçerli belge</p>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted">Belge</dt><dd>{cert.title} ({cert.kindLabel})</dd>
            <dt className="text-muted">Ad soyad</dt><dd className="font-medium">{cert.recipientName}</dd>
            <dt className="text-muted">Etkinlik</dt><dd><Link href={`/etkinlik/${cert.event.slug}`} className="hover:text-brand">{cert.event.name}</Link> ({cert.event.year})</dd>
            <dt className="text-muted">Düzenlenme</dt><dd>{formatDate(cert.issuedAt)}</dd>
            <dt className="text-muted">Numara</dt><dd className="font-mono">{cert.number}</dd>
          </dl>
        </div>
      ) : (
        <div role="alert" className="space-y-2 rounded-xl border border-danger bg-danger/10 p-5">
          <p className="text-lg font-semibold text-danger">✗ GEÇERSİZ — bu belge iptal edilmiştir</p>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted">Numara</dt><dd className="font-mono">{cert.number}</dd>
            <dt className="text-muted">Etkinlik</dt><dd>{cert.event.name} ({cert.event.year})</dd>
            <dt className="text-muted">İptal tarihi</dt><dd>{cert.revokedAt ? formatDate(cert.revokedAt) : "—"}</dd>
          </dl>
        </div>
      )}
      <Link href="/belge" className="text-sm text-muted hover:text-brand">Başka bir belge doğrula</Link>
    </div>
  );
}
