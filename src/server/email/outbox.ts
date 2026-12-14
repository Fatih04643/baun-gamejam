import "server-only";
import type { Db } from "../db";
import { renderTemplate, type EmailContent } from "./templates";

export interface EnqueueOptions {
  to: string;
  content: EmailContent;
  eventId?: string | null;
  entityType?: string;
  entityId?: string;
}

/**
 * E-postayı kuyruğa ekler. İş kaydını oluşturan transaction'ın istemcisi (tx) verilmelidir:
 * böylece "kayıt oluştu ama e-posta kaybolmadı" ya da "kayıt geri alındı ama e-posta gitti" durumları oluşmaz.
 */
export async function enqueueEmail(client: Db, options: EnqueueOptions): Promise<void> {
  const content = await applyOverride(client, options.content);
  await client.emailOutbox.create({
    data: {
      toEmail: options.to,
      templateKey: content.templateKey,
      subject: content.subject,
      bodyText: content.text,
      eventId: options.eventId ?? null,
      entityType: options.entityType,
      entityId: options.entityId,
    },
  });
}

/** Sistem yöneticisinin panelden düzenlediği şablon varsa konu ve metni ondan üretir. */
async function applyOverride(client: Db, content: EmailContent): Promise<EmailContent> {
  const override = await client.emailTemplateOverride.findUnique({
    where: { templateKey: content.templateKey },
    select: { subject: true, body: true, isActive: true },
  });
  if (!override?.isActive) return content;
  const vars = content.vars ?? {};
  // Konu satırında satır sonu olamaz (başlık enjeksiyonu).
  const subject = renderTemplate(override.subject, vars).replace(/[\r\n]+/g, " ").slice(0, 200);
  return { ...content, subject, text: renderTemplate(override.body, vars) };
}
