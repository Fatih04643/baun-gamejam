import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";

/** E-posta gönderim durumunun takibi ve başarısız gönderimlerin yeniden denenmesi (madde 05). */

const STATUSES = ["PENDING", "SENDING", "SENT", "FAILED"] as const;

export async function listEventEmails(actor: Actor, eventId: string, rawStatus?: string) {
  assertEventPermission(actor, eventId, "email.monitor");
  const status = z.enum(STATUSES).optional().catch(undefined).parse(rawStatus);
  const [items, counts] = await Promise.all([
    db.emailOutbox.findMany({
      where: { eventId, ...(status && { status }) },
      orderBy: { createdAt: "desc" },
      take: 200,
      // Gövde (doğrulama/aktivasyon bağlantıları içerir) listelenmez.
      select: {
        id: true,
        toEmail: true,
        subject: true,
        templateKey: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        sentAt: true,
      },
    }),
    db.emailOutbox.groupBy({ by: ["status"], where: { eventId }, _count: true }),
  ]);
  return { items, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number> };
}

export async function retryEmail(actor: Actor, eventId: string, emailId: string) {
  assertEventPermission(actor, eventId, "email.monitor");
  const id = z.uuid().safeParse(emailId);
  if (!id.success) throw errors.notFound("E-posta bulunamadı.");

  const { count } = await db.emailOutbox.updateMany({
    where: { id: id.data, eventId, status: "FAILED" },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lastError: null },
  });
  if (count !== 1) throw errors.notFound("Yeniden gönderilecek başarısız e-posta bulunamadı.");
  await writeAudit(db, { actorId: actor.userId, eventId, action: "email.retried", entityType: "EmailOutbox", entityId: id.data });
}
