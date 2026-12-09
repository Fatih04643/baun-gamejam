import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasEventPermission } from "@/server/auth/permissions";
import { getSelectionPreview } from "@/server/modules/applications/evaluation.service";
import { formatDate } from "@/lib/format";
import { applySelectionAction, publishDecisionsAction, recomputeAction } from "../actions";
import { APP_STATUS_LABELS, CATEGORY_LABELS } from "../labels";

export const metadata: Metadata = { title: "Sıralama ve seçim" };

type Row = { id: string; fullName: string; classYear: number; computedScore: string | null; status: keyof typeof APP_STATUS_LABELS; isManualDecision: boolean; previouslyRejectedCount: number };

function List({ title, rows, eventId }: { title: string; rows: Row[]; eventId: string }) {
  return (
    <div>
      <h4 className="mb-1 text-sm font-medium">{title} ({rows.length})</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">—</p>
      ) : (
        <ol className="list-inside list-decimal space-y-0.5 text-sm">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/panel/etkinlik/${eventId}/basvurular/${r.id}`} className="hover:text-brand">{r.fullName}</Link>
              <span className="text-muted"> · {r.computedScore ?? "puansız"} · {r.classYear}. sınıf</span>
              {r.isManualDecision && <span className="ml-1 text-xs text-amber-700 dark:text-amber-300">manuel</span>}
              {r.status !== "SUBMITTED" && r.status !== "UNDER_REVIEW" && <span className="ml-1 text-xs text-muted">[{APP_STATUS_LABELS[r.status]}]</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default async function SelectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  if (!hasEventPermission(actor, id, "application.decide")) notFound();

  const { proposal, decisionsPublishedAt, eventStatus } = await getSelectionPreview(actor, id);
  const locked = !!decisionsPublishedAt || eventStatus !== "PUBLISHED";
  const hidden = { eventId: id };

  return (
    <div className="space-y-6">
      {decisionsPublishedAt ? (
        <p role="status" className="rounded-lg border border-brand/40 bg-brand/10 p-4 text-sm">
          Sonuçlar {formatDate(decisionsPublishedAt)} tarihinde açıklandı. Puan ve kararlar artık değiştirilemez; boşalan
          kontenjanlar yedek listeden otomatik doldurulur.
        </p>
      ) : (
        <section className="space-y-3 rounded-xl border border-border bg-surface p-5">
          <h3 className="font-medium">Adımlar</h3>
          <ol className="list-inside list-decimal space-y-1 text-sm text-muted">
            <li>Değerlendiriciler başvuruları puanlar.</li>
            <li>Puanları yeniden hesaplayın (ağırlıklı ortalama + sınıf önceliği + önceki ret bonusu).</li>
            <li>Önerilen listeyi inceleyin; gerekirse başvuru sayfasından gerekçeli manuel karar verin.</li>
            <li>Seçimi uygulayın, ardından sonuçları açıklayın (asil adaylara davet e-postası gider).</li>
          </ol>
          {!locked && (
            <div className="flex flex-wrap gap-4 pt-2">
              <ActionForm action={recomputeAction} hidden={hidden} submitLabel="1 · Puanları yeniden hesapla" variant="secondary" successText="Hesaplandı." />
              <ActionForm action={applySelectionAction} hidden={hidden} submitLabel="2 · Seçimi uygula" variant="secondary" successText="Uygulandı." confirmText="Önerilen asil/yedek/red listesi başvurulara uygulansın mı? (Manuel kararlar korunur.)" />
              <ActionForm action={publishDecisionsAction} hidden={hidden} submitLabel="3 · Sonuçları açıkla" successText="Sonuçlar açıklandı." confirmText="Sonuçlar açıklanacak ve adaylara e-posta gönderilecek. Bu işlem geri alınamaz. Devam edilsin mi?" />
            </div>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {proposal.map((p) => (
          <section key={p.category} className="space-y-4 rounded-xl border border-border bg-surface p-5">
            <div>
              <h3 className="font-medium">{CATEGORY_LABELS[p.category]}</h3>
              <p className="text-xs text-muted">
                Kontenjan {p.seats} asil · {p.waitlistSize} yedek{p.unscored > 0 && ` · ${p.unscored} başvuru puansız`}
              </p>
            </div>
            <List title="Asil" rows={p.accepted} eventId={id} />
            <List title="Yedek" rows={p.waitlisted} eventId={id} />
            <details>
              <summary className="cursor-pointer text-sm text-muted">Diğerleri ({p.rejected.length})</summary>
              <div className="mt-2"><List title="Red / kapsam dışı" rows={p.rejected} eventId={id} /></div>
            </details>
          </section>
        ))}
      </div>
    </div>
  );
}
