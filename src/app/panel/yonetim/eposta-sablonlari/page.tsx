import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { listEmailTemplates } from "@/server/modules/notifications/email-templates.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { cardClass, inputClass } from "@/app/panel/jam/labels";
import { resetEmailTemplateAction, saveEmailTemplateAction } from "@/app/panel/_actions/notifications";

export const metadata: Metadata = { title: "E-posta şablonları" };

/** Sistem yöneticisi: varsayılan e-posta metinlerini {{değişken}} yer tutucularıyla geçersiz kılar. */
export default async function EmailTemplatesPage() {
  const actor = await getActor((await requirePageSession()).user);
  const templates = await orNotFound(listEmailTemplates(actor));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">E-posta şablonları</h1>
        <p className="text-sm text-muted">
          Bir şablonu düzenlediğinizde yeni gönderilen e-postalar bu metni kullanır. Şablonlar düz metindir. “Varsayılana dön” düzenlemeyi siler.
        </p>
      </div>
      {templates.map((t) => (
        <details key={t.key} className={cardClass}>
          <summary className="cursor-pointer">
            <span className="font-medium">{t.label}</span>{" "}
            <span className="font-mono text-xs text-muted">{t.key}</span>
            {t.override && <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${t.override.isActive ? "bg-brand/15 text-brand" : "bg-border text-muted"}`}>{t.override.isActive ? "özelleştirildi" : "pasif"}</span>}
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted">Değişkenler: {t.vars.map((v) => `{{${v}}}`).join(" ")}</p>
            <ActionForm action={saveEmailTemplateAction} hidden={{ key: t.key }} submitLabel="Kaydet" successText="Kaydedildi.">
              <label className="block text-sm">Konu<input name="subject" required maxLength={200} defaultValue={t.override?.subject ?? `{{eventName}} — `} className={inputClass} /></label>
              <label className="block text-sm">Metin<textarea name="body" required rows={8} maxLength={10000} defaultValue={t.override?.body ?? ""} placeholder={`Merhaba {{fullName}},\n\n…`} className={`${inputClass} font-mono`} /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={t.override?.isActive ?? true} /> Etkin</label>
            </ActionForm>
            {t.override && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span>Son değişiklik: {formatDateTime(t.override.updatedAt)}{t.override.updatedBy ? ` · ${t.override.updatedBy.fullName}` : ""}</span>
                <ActionForm action={resetEmailTemplateAction} hidden={{ key: t.key }} submitLabel="Varsayılana dön" variant="danger" confirmText="Özelleştirilmiş metin silinip varsayılan şablona dönülsün mü?" className="space-y-0" />
              </div>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
