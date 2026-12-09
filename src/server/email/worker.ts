import "server-only";
import { db } from "../db";
import { getEmailTransport, type EmailTransport } from "./transport";

interface ClaimedEmail {
  id: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  attempts: number;
  maxAttempts: number;
}

/** Yeniden deneme aralığı: 1, 2, 4, 8, … dakika (en fazla 60). */
export function backoffMs(attempts: number): number {
  return Math.min(60, 2 ** Math.max(0, attempts - 1)) * 60_000;
}

/**
 * Kuyruktaki e-postaları gönderir.
 *  - `FOR UPDATE SKIP LOCKED`: birden fazla işçi aynı e-postayı iki kez almaz.
 *  - Alınan e-posta 5 dakikalığına "kiralanır" (SENDING + nextAttemptAt); işçi çökerse sonra tekrar alınır.
 *  - Hata durumunda artan aralıkla yeniden denenir; deneme hakkı bitince FAILED olur ve panelden elle tekrar gönderilebilir.
 */
export async function processOutbox(options: { transport?: EmailTransport; batchSize?: number } = {}) {
  const transport = options.transport ?? getEmailTransport();
  const batchSize = options.batchSize ?? 20;

  const claimed = await db.$queryRaw<ClaimedEmail[]>`
    UPDATE "EmailOutbox"
       SET "status" = 'SENDING', "attempts" = "attempts" + 1, "nextAttemptAt" = now() + interval '5 minutes'
     WHERE "id" IN (
       SELECT "id" FROM "EmailOutbox"
        WHERE "status" IN ('PENDING', 'SENDING')
          AND "nextAttemptAt" <= now()
          AND "attempts" < "maxAttempts"
        ORDER BY "createdAt"
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED)
    RETURNING "id", "toEmail", "subject", "bodyText", "attempts", "maxAttempts"`;

  let sent = 0;
  let failed = 0;
  for (const email of claimed) {
    try {
      await transport.send({ id: email.id, to: email.toEmail, subject: email.subject, text: email.bodyText });
      await db.emailOutbox.update({
        where: { id: email.id },
        data: { status: "SENT", sentAt: new Date(), lastError: null },
      });
      sent++;
    } catch (error) {
      failed++;
      const exhausted = email.attempts >= email.maxAttempts;
      // Hata mesajı kısaltılır; SMTP parolası gibi bilgiler URL'de olabileceği için URL'ler maskelenir.
      const message = (error instanceof Error ? error.message : String(error))
        .replace(/[a-z]+:\/\/[^\s]+/gi, "[url]")
        .slice(0, 500);
      await db.emailOutbox.update({
        where: { id: email.id },
        data: {
          status: exhausted ? "FAILED" : "PENDING",
          lastError: message,
          nextAttemptAt: new Date(Date.now() + backoffMs(email.attempts)),
        },
      });
    }
  }
  return { claimed: claimed.length, sent, failed };
}
