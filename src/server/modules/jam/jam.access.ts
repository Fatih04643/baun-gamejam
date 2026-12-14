import "server-only";
import { z } from "zod";
import type { Db } from "@/server/db";
import { errors } from "@/server/errors";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { parseEventSettings } from "../events/event-settings";

/**
 * Faz 4 ortak erişim kontrolleri.
 *  - Takım kaynakları DAİMA eventId + teamId ile aranır; başka etkinliğin/takımın kimliği "bulunamadı" döner.
 *  - Katılımcı yalnızca AKTİF üyesi olduğu takıma erişir. Takımdan ayrılan kişinin erişimi bir sonraki istekte kalkar
 *    (üyelik ve roller her istekte veritabanından okunur — kabul testi 12).
 */

export const uuid = z.uuid();

export function parseId(value: unknown, message = "Kayıt bulunamadı."): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw errors.notFound(message);
  return parsed.data;
}

export async function loadEvent(client: Db, eventId: string) {
  const event = await client.event.findUnique({ where: { id: parseId(eventId, "Etkinlik bulunamadı.") }, select: { id: true, name: true, slug: true, status: true, settings: true } });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  return { ...event, config: parseEventSettings(event.settings) };
}

export function assertWritable(event: { status: string }) {
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
}

/** Katılımcının bu etkinlikteki aktif takım üyeliği (yoksa null). */
export async function findMyMembership(client: Db, actor: Actor, eventId: string) {
  if (!hasEventPermission(actor, eventId, "team.participate")) return null;
  return client.teamMember.findFirst({
    where: { eventId, userId: actor.userId, isActive: true, team: { isActive: true } },
    select: { id: true, teamId: true, category: true },
  });
}

export async function requireMyTeam(client: Db, actor: Actor, eventId: string) {
  const membership = await findMyMembership(client, actor, eventId);
  if (!membership) throw errors.notFound("Bu etkinlikte bir takımınız yok.");
  return membership;
}

/**
 * Takım çalışma alanını görebilecekler: takımın aktif üyesi, organizatör ve destek veren eğitmenler.
 * Diğer herkes için takım "yok" sayılır.
 */
export async function assertCanViewTeam(client: Db, actor: Actor, eventId: string, teamId: string) {
  const id = parseId(teamId, "Takım bulunamadı.");
  const team = await client.team.findFirst({ where: { id, eventId, isActive: true }, select: { id: true } });
  if (!team) throw errors.notFound("Takım bulunamadı.");
  if (hasEventPermission(actor, eventId, "team.manage") || hasEventPermission(actor, eventId, "support.respond")) {
    return { teamId: id, isMember: false };
  }
  const membership = await findMyMembership(client, actor, eventId);
  if (membership?.teamId !== id) throw errors.notFound("Takım bulunamadı.");
  return { teamId: id, isMember: true };
}
