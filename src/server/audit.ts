import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "./db";

/** Denetim kaydına asla yazılmaması gereken anahtarlar (gizli bilgi sızıntısı önlemi). */
const SECRET_KEYS = /pass(word)?|token|secret|hash|transcript/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, SECRET_KEYS.test(key) ? "[gizli]" : redact(v)]),
    );
  }
  return value;
}

export interface AuditEntry {
  actorId?: string | null;
  eventId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

/**
 * Kritik işlemi denetim kaydına yazar. İş işlemiyle aynı transaction'a (tx) verilirse
 * işlem geri alındığında kayıt da geri alınır; böylece "olmamış işlemin kaydı" oluşmaz.
 */
export async function writeAudit(client: Db, entry: AuditEntry): Promise<void> {
  await client.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      eventId: entry.eventId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: redact(entry.metadata ?? {}) as Prisma.InputJsonValue,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}
