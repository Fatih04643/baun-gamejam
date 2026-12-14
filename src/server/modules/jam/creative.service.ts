import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import type { CreativeKind } from "@/generated/prisma/enums";
import { assertWritable, findMyMembership, loadEvent } from "./jam.access";
import { missingCreativeCount, normalizeColor } from "./jam.rules";

/**
 * Yaratıcı girdiler (madde 09).
 *  - Sayı ve türler etkinlik ayarlarından gelir (ör. 2 kavram, 2 renk, 1 cümle).
 *  - Son tarihe (ayar yoksa takımlar oluşturulana) kadar düzenlenebilir.
 *  - Takım oluşturulana kadar diğer katılımcılardan gizlidir; sonra yalnızca aynı takımdakiler görür.
 */

async function teamsFormed(eventId: string) {
  return (await db.team.count({ where: { eventId, isActive: true } })) > 0;
}

export async function getCreativeForm(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "team.participate");
  const event = await loadEvent(db, eventId);
  const [inputs, formed] = await Promise.all([
    db.creativeInput.findMany({ where: { eventId, userId: actor.userId }, orderBy: [{ kind: "asc" }, { slot: "asc" }] }),
    teamsFormed(eventId),
  ]);
  const deadline = event.config.creative.deadline ? new Date(event.config.creative.deadline) : null;
  const editable = event.status !== "ARCHIVED" && !formed && (!deadline || new Date() <= deadline);
  return { config: event.config.creative, deadline, editable, teamsFormed: formed, inputs };
}

export async function saveCreativeInputs(actor: Actor, eventId: string, raw: { concepts: unknown[]; colors: unknown[]; sentences: unknown[] }) {
  assertEventPermission(actor, eventId, "team.participate");
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  const { creative } = event.config;
  if (creative.deadline && new Date() > new Date(creative.deadline)) throw errors.conflict("Yaratıcı girdi son tarihi geçti.");
  if (await teamsFormed(eventId)) throw errors.conflict("Takımlar oluşturuldu; girdiler artık değiştirilemez.");

  const text = (max: number, label: string) => z.string().trim().max(max, `${label} en fazla ${max} karakter.`);
  const data = parseInput(
    z.object({
      concepts: z.array(text(60, "Kavram")).length(creative.conceptCount),
      colors: z.array(z.string()).length(creative.colorCount),
      sentences: z.array(text(300, "Cümle")).length(creative.sentenceCount),
    }),
    raw,
  );

  const rows: Array<{ kind: CreativeKind; slot: number; value: string }> = [];
  data.concepts.forEach((v, slot) => v && rows.push({ kind: "CONCEPT", slot, value: v }));
  data.sentences.forEach((v, slot) => v && rows.push({ kind: "SENTENCE", slot, value: v }));
  data.colors.forEach((v, slot) => {
    if (!v.trim()) return;
    const color = normalizeColor(v);
    if (!color) throw errors.validation(`${slot + 1}. renk geçersiz (#RRGGBB).`, { [`color${slot}`]: ["Geçersiz renk."] });
    rows.push({ kind: "COLOR", slot, value: color });
  });

  await db.$transaction(async (tx) => {
    // Takım oluşturma ile yarışmasın: etkinlik bazlı kilit (takım oluşturma da aynı kilidi alır).
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`teams:${eventId}`}))`;
    if ((await tx.team.count({ where: { eventId, isActive: true } })) > 0) throw errors.conflict("Takımlar oluşturuldu; girdiler artık değiştirilemez.");
    await tx.creativeInput.deleteMany({ where: { eventId, userId: actor.userId } });
    if (rows.length) await tx.creativeInput.createMany({ data: rows.map((r) => ({ ...r, eventId, userId: actor.userId })) });
  });
  return { missing: missingCreativeCount(rows, creative) };
}

/** Takımdaki herkesin girdileri — yalnızca takımın aktif üyesi (veya organizatör) görür. */
export async function getTeamCreativeInputs(actor: Actor, eventId: string, teamId: string) {
  const isManager = hasEventPermission(actor, eventId, "team.manage");
  if (!isManager) {
    const membership = await findMyMembership(db, actor, eventId);
    if (membership?.teamId !== teamId) throw errors.notFound("Takım bulunamadı.");
  }
  const members = await db.teamMember.findMany({ where: { teamId, eventId, isActive: true }, select: { userId: true } });
  return db.creativeInput.findMany({
    where: { eventId, userId: { in: members.map((m) => m.userId) } },
    orderBy: [{ kind: "asc" }, { slot: "asc" }],
    select: { kind: true, value: true, userId: true, user: { select: { fullName: true } } },
  });
}

/** Organizatör: eksik girdi takibi. */
export async function getCreativeStatus(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "team.manage");
  const event = await loadEvent(db, eventId);
  const [participants, inputs] = await Promise.all([
    db.eventMember.findMany({
      where: { eventId, role: "PARTICIPANT", isActive: true },
      select: { category: true, user: { select: { id: true, fullName: true } } },
      orderBy: { user: { fullName: "asc" } },
    }),
    db.creativeInput.findMany({ where: { eventId }, select: { userId: true, kind: true } }),
  ]);
  const rows = participants.map((p) => {
    const mine = inputs.filter((i) => i.userId === p.user.id);
    return { userId: p.user.id, fullName: p.user.fullName, category: p.category, filled: mine.length, missing: missingCreativeCount(mine, event.config.creative) };
  });
  return { config: event.config.creative, rows, incomplete: rows.filter((r) => r.missing > 0).length };
}
