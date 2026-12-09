import "server-only";
import type { Db } from "../db";
import type { EmailContent } from "./templates";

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
  await client.emailOutbox.create({
    data: {
      toEmail: options.to,
      templateKey: options.content.templateKey,
      subject: options.content.subject,
      bodyText: options.content.text,
      eventId: options.eventId ?? null,
      entityType: options.entityType,
      entityId: options.entityId,
    },
  });
}
