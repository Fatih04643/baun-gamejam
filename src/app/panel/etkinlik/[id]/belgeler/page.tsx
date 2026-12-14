import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/server/db";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { computeCandidates, getTemplates, listEventCertificates } from "@/server/modules/certificates/certificates.service";
import { CERTIFICATE_KIND_LABELS, CERTIFICATE_PLACEHOLDERS } from "@/server/modules/certificates/certificates.rules";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { formatDate } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import {
  issueCertificatesAction,
  revokeCertificateAction,
  saveCertificateSettingsAction,
  saveCertificateTemplateAction,
} from "@/app/panel/_actions/certificates";

export const metadata: Metadata = { title: "Belgeler" };

/** Belge şablonları, uygunluk ön izlemesi, toplu düzenleme ve iptal. */
export default async function CertificatesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const candidates = await orNotFound(computeCandidates(actor, id));
  const [templates, issued, event] = await Promise.all([
    getTemplates(id),
    listEventCertificates(actor, id),
    db.event.findUniqueOrThrow({ where: { id }, select: { settings: true } }),
  ]);
  const cfg = parseEventSettings(event.settings).certificates;
  const kinds = Object.keys(CERTIFICATE_KIND_LABELS) as Array<keyof typeof CERTIFICATE_KIND_LABELS>;
  const pendingByKind = Object.fromEntries(kinds.map((k) => [k, candidates.filter((c) => c.kind === k && c.eligible && c.existing?.status !== "ISSUED").length]));

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="space-y-3">
          <h2 className="font-semibold">Uygunluk ve düzenleme</h2>
          <ActionForm action={issueCertificatesAction} hidden={{ eventId: id }} submitLabel="Uygun olanlara belge düzenle" successText="Belgeler düzenlendi; sahiplerine bildirim gönderildi." confirmText="Seçilen türlerde uygun olup belgesi olmayan herkese belge düzenlenecek. Devam edilsin mi?" className={cardClass}>
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="sr-only">Belge türleri</legend>
              {kinds.map((k) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input type="checkbox" name="kinds" value={k} defaultChecked={pendingByKind[k]! > 0} />
                  {CERTIFICATE_KIND_LABELS[k]} <span className="text-muted">({pendingByKind[k]} bekliyor)</span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-muted">Tekrar çalıştırmak güvenlidir: geçerli belgesi olan kişiye ikinci belge düzenlenmez.</p>
          </ActionForm>

          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Kişi</th>
                  <th scope="col" className="px-3 py-2 font-medium">Belge</th>
                  <th scope="col" className="px-3 py-2 font-medium">Koşul</th>
                  <th scope="col" className="px-3 py-2 font-medium">Durum</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <tr key={`${c.userId}-${c.kind}-${c.awardCategoryId ?? ""}`} className="border-b border-border last:border-0">
                    <td className="px-3 py-2">{c.fullName}</td>
                    <td className="px-3 py-2">{c.label}</td>
                    <td className="px-3 py-2 text-muted">{c.reason}</td>
                    <td className="px-3 py-2">
                      {c.existing?.status === "ISSUED" ? (
                        <span className="text-brand">Düzenlendi</span>
                      ) : c.eligible ? (
                        <span>Uygun{c.existing?.status === "REVOKED" ? " (önceki iptal)" : ""}</span>
                      ) : (
                        <span className="text-danger">Koşul sağlanmadı</span>
                      )}
                    </td>
                  </tr>
                ))}
                {candidates.length === 0 && (
                  <tr><td colSpan={4} className="px-3 py-4 text-center text-muted">Aday yok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside>
          <ActionForm action={saveCertificateSettingsAction} hidden={{ eventId: id }} submitLabel="Kaydet" successText="Kaydedildi." className={cardClass}>
            <h2 className="font-semibold">Belge koşulları</h2>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requireAttendance" defaultChecked={cfg.requireAttendance} /> Katılımcıda devam eşiği aranır</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requireSubmission" defaultChecked={cfg.requireSubmission} /> Katılımcının takımı oyun teslim etmiş olmalı</label>
            <label className="block text-sm">Jüri belgesi için en az gönderilmiş değerlendirme
              <input type="number" name="juryMinEvaluations" min={0} max={100} defaultValue={cfg.juryMinEvaluations} className={inputClass} />
            </label>
            <p className="text-xs text-muted">Devam eşiği “Devam” sekmesindeki ayardır. Ödül belgeleri yalnızca açıklanmış sonuçlardan üretilir.</p>
          </ActionForm>
        </aside>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Düzenlenen belgeler <span className="text-sm text-muted">({issued.length})</span></h2>
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {issued.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
              <div>
                <p>
                  <strong>{c.recipientName}</strong> · {c.title}
                  {c.awardCategory ? ` (${c.awardCategory.name})` : ""}
                </p>
                <p className="text-xs text-muted">
                  <Link href={`/belge/${c.number}`} className="font-mono hover:text-brand">{c.number}</Link> · {formatDate(c.issuedAt)}
                  {c.status === "REVOKED" && <span className="text-danger"> · İPTAL ({c.revokedAt ? formatDate(c.revokedAt) : ""}): {c.revokeReason}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <a href={`/api/belge/${c.number}/pdf`} className="rounded-md border border-border px-3 py-1.5 hover:border-brand">PDF</a>
                {c.status === "ISSUED" && (
                  <ActionForm action={revokeCertificateAction} hidden={{ eventId: id, certificateId: c.id }} submitLabel="İptal et" variant="danger" confirmText="Belge iptal edilecek; doğrulama sayfasında geçersiz görünecek ve sahibi indiremeyecek. Bu işlem geri alınamaz." className="flex items-end gap-2 space-y-0">
                    <input name="reason" required minLength={5} placeholder="İptal gerekçesi" className={`${inputClass} w-48`} />
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
          {issued.length === 0 && <li className="px-4 py-3 text-sm text-muted">Henüz belge düzenlenmedi.</li>}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Şablonlar</h2>
        <p className="text-sm text-muted">
          Yer tutucular: {CERTIFICATE_PLACEHOLDERS.map((p) => `{${p}}`).join(", ")}. Düzenlenmiş belgeler şablon değişikliğinden etkilenmez.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => (
            <ActionForm key={t.kind} action={saveCertificateTemplateAction} hidden={{ eventId: id, kind: t.kind }} submitLabel="Şablonu kaydet" successText="Kaydedildi." className={cardClass}>
              <h3 className="font-medium">{t.label} {t.isDefault && <span className="text-xs text-muted">(varsayılan)</span>}</h3>
              <label className="block text-sm">Başlık<input name="title" defaultValue={t.title} required maxLength={150} className={inputClass} /></label>
              <label className="block text-sm">Metin<textarea name="body" defaultValue={t.body} required rows={3} maxLength={2000} className={inputClass} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-sm">İmzalayan<input name="signatoryName" defaultValue={t.signatoryName} required className={inputClass} /></label>
                <label className="block text-sm">Unvan<input name="signatoryTitle" defaultValue={t.signatoryTitle} required className={inputClass} /></label>
              </div>
              <label className="flex items-center gap-2 text-sm">Vurgu rengi<input type="color" name="accentColor" defaultValue={t.accentColor} className="h-8 w-12 rounded border border-border" /></label>
            </ActionForm>
          ))}
        </div>
      </section>
    </div>
  );
}
