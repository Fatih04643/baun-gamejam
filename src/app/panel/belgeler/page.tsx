import type { Metadata } from "next";
import Link from "next/link";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { listMyCertificates } from "@/server/modules/certificates/certificates.service";
import { CERTIFICATE_KIND_LABELS } from "@/server/modules/certificates/certificates.rules";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Belgelerim" };

/** Kullanıcının tüm etkinliklerdeki belgeleri; geçmiş ve iptal edilmiş belgeler dahil. */
export default async function MyCertificatesPage() {
  const actor = await getActor((await requirePageSession()).user);
  const items = await listMyCertificates(actor);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Belgelerim</h1>
      {items.length === 0 && <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted">Henüz belgeniz yok.</p>}
      <ul className="space-y-3">
        {items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
            <div>
              <p className="font-medium">{c.title} <span className="text-sm text-muted">· {CERTIFICATE_KIND_LABELS[c.kind]}</span></p>
              <p className="text-sm text-muted">{c.event.name} ({c.event.year}) · {formatDate(c.issuedAt)}</p>
              <p className="text-xs"><Link href={`/belge/${c.number}`} className="font-mono text-muted hover:text-brand">{c.number}</Link></p>
            </div>
            {c.status === "ISSUED" ? (
              <a href={`/api/belge/${c.number}/pdf`} className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-brand-contrast">PDF indir</a>
            ) : (
              <span className="rounded-md bg-danger/10 px-3 py-1.5 text-sm text-danger">İptal edildi{c.revokedAt ? ` · ${formatDate(c.revokedAt)}` : ""}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
