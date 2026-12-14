import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor, EventPermission } from "@/server/auth/permissions";
import { eventSettingsSchema, parseEventSettings } from "./event-settings";

/**
 * Etkinlik ayarlarının tek bir bölümünü günceller (yapılandırma ilkesi, madde 20). Bölüm şeması doğrular,
 * diğer bölümler olduğu gibi korunur; satır kilitlenir (eşzamanlı iki kayıt birbirinin bölümünü ezmez).
 */
const SECTION_PERMISSIONS = {
  reminders: "announcement.manage",
  media: "media.moderate",
  certificates: "certificate.manage",
} as const satisfies Partial<Record<keyof z.infer<typeof eventSettingsSchema>, EventPermission>>;

export type SettingsSection = keyof typeof SECTION_PERMISSIONS;

export async function saveSettingsSection(actor: Actor, eventId: string, section: SettingsSection, input: unknown) {
  const id = z.uuid().safeParse(eventId);
  if (!id.success || !(section in SECTION_PERMISSIONS)) throw errors.notFound("Etkinlik bulunamadı.");
  assertEventPermission(actor, id.data, SECTION_PERMISSIONS[section]);
  const shape = eventSettingsSchema.shape[section];
  const values = parseInput(shape, input);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ settings: unknown; status: string }[]>`
      SELECT "settings", "status" FROM "Event" WHERE "id" = ${id.data}::uuid FOR UPDATE`;
    if (!rows[0]) throw errors.notFound("Etkinlik bulunamadı.");
    if (rows[0].status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
    const current = parseEventSettings(rows[0].settings);
    const next = { ...current, [section]: values };
    await tx.event.update({ where: { id: id.data }, data: { settings: next as Prisma.InputJsonValue } });
    await writeAudit(tx, { actorId: actor.userId, eventId: id.data, action: "event.settings", entityType: "Event", entityId: id.data, metadata: { section, values } });
  });
}
