import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import type { ParticipantCategory } from "@/generated/prisma/enums";
import { assertWritable, loadEvent, parseId } from "./jam.access";
import { buildTeams, teamCompositionIssues, type ProposedTeam, type TeamConfig } from "./jam.rules";

/**
 * Takım oluşturma (madde 10).
 *  Ön izleme → (yeniden oluştur) → uygula. Her deneme TeamFormation tablosunda saklanır (oluşturma geçmişi).
 *  Manuel değişiklikler ve ayrılmalar gerekçeyle TeamChange tablosuna yazılır.
 *  Etkinlik bazlı danışma kilidi (advisory lock) yaratıcı girdi kaydı ve eşzamanlı uygulamalarla yarışı önler.
 */

const lockTeams = (tx: Db, eventId: string) => tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`teams:${eventId}`}))`;

const reasonField = z.string().trim().min(5, "Gerekçe en az 5 karakter olmalı.").max(500);

async function activeParticipants(client: Db, eventId: string) {
  const members = await client.eventMember.findMany({
    where: { eventId, role: "PARTICIPANT", isActive: true, user: { isActive: true } },
    select: { userId: true, category: true, user: { select: { fullName: true } } },
  });
  const missing = members.filter((m) => !m.category);
  if (missing.length) throw errors.conflict(`${missing.length} katılımcının kategorisi (programcı/tasarımcı) belirsiz.`);
  return members.map((m) => ({ userId: m.userId, category: m.category as ParticipantCategory, fullName: m.user.fullName }));
}

async function assertJamNotStarted(client: Db, eventId: string) {
  const jam = await client.gameJam.findUnique({ where: { eventId }, select: { startsAt: true } });
  if (jam && new Date() >= jam.startsAt) throw errors.conflict("Game Jam başladı; takımlar yeniden oluşturulamaz. Manuel değişiklik yapın.");
}

const configSchema = z.object({
  teamCount: z.coerce.number().int().min(1, "Takım sayısı en az 1.").max(100),
  programmersPerTeam: z.coerce.number().int().min(0).max(10),
  designersPerTeam: z.coerce.number().int().min(0).max(10),
  distributeExtras: z.boolean(),
});

/**
 * Yeni ön izleme üretir. Kurallar karşılanmıyorsa (ör. yetersiz tasarımcı) hiçbir takım üretilmez
 * ve hata döner (kabul testi 10). Yapılandırma etkinlik ayarlarına kaydedilir.
 */
export async function previewFormation(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "team.manage");
  const config: TeamConfig = parseInput(configSchema, input);
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  await assertJamNotStarted(db, eventId);

  const participants = await activeParticipants(db, eventId);
  const seed = randomBytes(16).toString("hex");
  const result = buildTeams(participants, config, seed);
  if (!result.ok) throw errors.validation(result.error);

  const names = new Map(participants.map((p) => [p.userId, p.fullName]));
  return db.$transaction(async (tx) => {
    await tx.event.update({
      where: { id: eventId },
      data: { settings: { ...(event.settings as object), teams: { ...config } } },
    });
    await tx.teamFormation.updateMany({ where: { eventId, status: "PREVIEW" }, data: { status: "DISCARDED" } });
    const formation = await tx.teamFormation.create({
      data: {
        eventId,
        seed,
        config: { ...config },
        createdById: actor.userId,
        proposal: {
          teams: result.teams.map((t) => ({ number: t.number, members: t.members.map((m) => ({ ...m, fullName: names.get(m.userId) ?? "" })) })),
          participantIds: participants.map((p) => p.userId).sort(),
          warnings: result.warnings,
        },
      },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "team.formationPreviewed",
      entityType: "TeamFormation",
      entityId: formation.id,
      metadata: { ...config, participants: participants.length },
    });
    return formation;
  });
}

type Proposal = { teams: Array<Omit<ProposedTeam, "members"> & { members: Array<{ userId: string; category: ParticipantCategory; fullName: string }> }>; participantIds: string[]; warnings: string[] };

/** Ön izlemeyi uygular: önceki takımlar pasifleşir, yeni takımlar ve üyelikler oluşur, katılımcılara bildirim gider. */
export async function applyFormation(actor: Actor, eventId: string, formationId: string) {
  assertEventPermission(actor, eventId, "team.manage");
  const id = parseId(formationId, "Ön izleme bulunamadı.");

  return db.$transaction(
    async (tx) => {
      await lockTeams(tx, eventId);
      const event = await loadEvent(tx, eventId);
      assertWritable(event);
      await assertJamNotStarted(tx, eventId);
      const formation = await tx.teamFormation.findFirst({ where: { id, eventId } });
      if (!formation) throw errors.notFound("Ön izleme bulunamadı.");
      if (formation.status !== "PREVIEW") throw errors.conflict("Bu ön izleme artık geçerli değil.");

      const proposal = formation.proposal as unknown as Proposal;
      const current = (await activeParticipants(tx, eventId)).map((p) => p.userId).sort();
      if (current.join() !== proposal.participantIds.join()) {
        throw errors.conflict("Ön izlemeden sonra katılımcı listesi değişti. Takımları yeniden oluşturun.");
      }
      if (await tx.game.count({ where: { eventId, team: { isActive: true } } })) {
        throw errors.conflict("Oyun kaydı açılmış takımlar var; takımlar yeniden oluşturulamaz.");
      }

      const now = new Date();
      await tx.teamMember.updateMany({ where: { eventId, isActive: true }, data: { isActive: false, leftAt: now } });
      await tx.team.updateMany({ where: { eventId, isActive: true }, data: { isActive: false } });
      await tx.teamFormation.updateMany({ where: { eventId, status: "APPLIED" }, data: { status: "SUPERSEDED" } });

      for (const t of proposal.teams) {
        await tx.team.create({
          data: {
            eventId,
            formationId: formation.id,
            number: t.number,
            name: `Takım ${t.number}`,
            members: { create: t.members.map((m) => ({ eventId, userId: m.userId, category: m.category })) },
          },
        });
      }
      await tx.teamFormation.update({ where: { id: formation.id }, data: { status: "APPLIED", appliedAt: now } });

      const users = await tx.user.findMany({ where: { id: { in: proposal.participantIds } }, select: { id: true, email: true, fullName: true } });
      const link = `${getEnv().APP_URL}/panel/jam/${eventId}/takim`;
      for (const t of proposal.teams) {
        const teammates = t.members.map((m) => m.fullName).join(", ");
        for (const m of t.members) {
          const u = users.find((x) => x.id === m.userId);
          if (!u) continue;
          await enqueueEmail(tx, {
            to: u.email,
            eventId,
            entityType: "TeamFormation",
            entityId: formation.id,
            content: emailTemplates.teamAssigned({ eventName: event.name, fullName: u.fullName, teamName: `Takım ${t.number}`, teammates, link }),
          });
        }
      }

      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "team.formationApplied",
        entityType: "TeamFormation",
        entityId: formation.id,
        metadata: { teams: proposal.teams.length, seed: formation.seed },
      });
      return { teams: proposal.teams.length };
    },
    { timeout: 60_000 },
  );
}

export async function discardFormation(actor: Actor, eventId: string, formationId: string) {
  assertEventPermission(actor, eventId, "team.manage");
  const { count } = await db.teamFormation.updateMany({
    where: { id: parseId(formationId), eventId, status: "PREVIEW" },
    data: { status: "DISCARDED" },
  });
  if (count !== 1) throw errors.notFound("Ön izleme bulunamadı.");
}

// ───────────────────────────── Manuel değişiklikler ─────────────────────────────

async function loadActiveTeam(tx: Db, eventId: string, teamId: string) {
  const team = await tx.team.findFirst({ where: { id: parseId(teamId, "Takım bulunamadı."), eventId, isActive: true } });
  if (!team) throw errors.notFound("Takım bulunamadı.");
  return team;
}

async function participantCategory(tx: Db, eventId: string, userId: string) {
  const member = await tx.eventMember.findFirst({ where: { eventId, userId, role: "PARTICIPANT", isActive: true }, select: { category: true } });
  if (!member?.category) throw errors.notFound("Katılımcı bulunamadı.");
  return member.category;
}

async function compositionWarnings(tx: Db, eventId: string, teamIds: string[], config: TeamConfig) {
  const warnings: string[] = [];
  for (const teamId of teamIds) {
    const team = await tx.team.findUnique({ where: { id: teamId }, select: { name: true, members: { where: { isActive: true }, select: { category: true } } } });
    if (!team) continue;
    const issues = teamCompositionIssues(team.members, config);
    if (issues.length) warnings.push(`${team.name}: ${issues.join(", ")}`);
  }
  return warnings;
}

/**
 * Bir katılımcıyı takıma ekler veya başka takıma taşır (gerekçe zorunlu).
 * Kompozisyon kuralını bozarsa işlem yapılır ama uyarı döner (organizatör bilinçli karar verir).
 */
export async function assignToTeam(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "team.manage");
  const { userId, teamId, reason } = parseInput(z.object({ userId: z.uuid(), teamId: z.uuid(), reason: reasonField }), input);

  return db.$transaction(async (tx) => {
    await lockTeams(tx, eventId);
    const event = await loadEvent(tx, eventId);
    assertWritable(event);
    const target = await loadActiveTeam(tx, eventId, teamId);
    const category = await participantCategory(tx, eventId, userId);
    const current = await tx.teamMember.findFirst({ where: { eventId, userId, isActive: true } });
    if (current?.teamId === target.id) throw errors.conflict("Katılımcı zaten bu takımda.");

    if (current) await tx.teamMember.update({ where: { id: current.id }, data: { isActive: false, leftAt: new Date() } });
    await tx.teamMember.create({ data: { teamId: target.id, eventId, userId, category } });
    await tx.teamChange.create({
      data: { eventId, userId, actorId: actor.userId, action: current ? "MOVED" : "ADDED", fromTeamId: current?.teamId ?? null, toTeamId: target.id, reason },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: current ? "team.memberMoved" : "team.memberAdded",
      entityType: "Team",
      entityId: target.id,
      metadata: { userId, fromTeamId: current?.teamId ?? null, reason },
    });
    return { warnings: await compositionWarnings(tx, eventId, [target.id, ...(current ? [current.teamId] : [])], event.config.teams) };
  });
}

/**
 * Katılımcıyı takımdan çıkarır. `leaveEvent` ise etkinlikten de ayrılır: katılımcı rolü pasifleşir ve
 * takım çalışma alanı, oyun teslimi gibi tüm yetkileri bir sonraki istekte kalkar (kabul testi 12).
 */
export async function removeFromTeam(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "team.manage");
  const { userId, reason, leaveEvent } = parseInput(
    z.object({ userId: z.uuid(), reason: reasonField, leaveEvent: z.boolean().default(false) }),
    input,
  );

  return db.$transaction(async (tx) => {
    await lockTeams(tx, eventId);
    const event = await loadEvent(tx, eventId);
    assertWritable(event);
    const current = await tx.teamMember.findFirst({ where: { eventId, userId, isActive: true } });
    if (!current && !leaveEvent) throw errors.notFound("Katılımcı bir takımda değil.");
    if (current) await tx.teamMember.update({ where: { id: current.id }, data: { isActive: false, leftAt: new Date() } });
    if (leaveEvent) {
      const { count } = await tx.eventMember.updateMany({ where: { eventId, userId, role: "PARTICIPANT", isActive: true }, data: { isActive: false } });
      if (count !== 1 && !current) throw errors.notFound("Katılımcı bulunamadı.");
    }
    await tx.teamChange.create({
      data: { eventId, userId, actorId: actor.userId, action: leaveEvent ? "LEFT" : "REMOVED", fromTeamId: current?.teamId ?? null, reason },
    });
    // Ayrılan kişinin destek taleplerindeki atamalar ve görev atamaları boşa çıkar.
    if (current) await tx.teamTask.updateMany({ where: { teamId: current.teamId, assigneeId: userId, status: { not: "DONE" } }, data: { assigneeId: null } });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: leaveEvent ? "team.participantLeft" : "team.memberRemoved",
      entityType: "TeamMember",
      entityId: current?.id ?? userId,
      metadata: { userId, teamId: current?.teamId ?? null, reason },
    });
    return { warnings: current ? await compositionWarnings(tx, eventId, [current.teamId], event.config.teams) : [] };
  });
}

// ───────────────────────────── Organizatör görünümü ─────────────────────────────

export async function getTeamsOverview(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "team.manage");
  const event = await loadEvent(db, eventId);
  const [teams, participants, formations, changes] = await Promise.all([
    db.team.findMany({
      where: { eventId, isActive: true },
      orderBy: { number: "asc" },
      select: {
        id: true,
        number: true,
        name: true,
        repoUrl: true,
        members: { where: { isActive: true }, select: { userId: true, category: true, roleTitle: true, user: { select: { fullName: true } } } },
      },
    }),
    activeParticipants(db, eventId).catch(() => []),
    db.teamFormation.findMany({
      where: { eventId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, status: true, seed: true, config: true, proposal: true, createdAt: true, appliedAt: true, createdBy: { select: { fullName: true } } },
    }),
    db.teamChange.findMany({
      where: { eventId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, action: true, reason: true, createdAt: true, fromTeamId: true, toTeamId: true, user: { select: { fullName: true } }, actor: { select: { fullName: true } } },
    }),
  ]);
  const assigned = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)));
  const teamNames = new Map(teams.map((t) => [t.id, t.name]));
  return {
    config: event.config.teams,
    counts: {
      programmers: participants.filter((p) => p.category === "PROGRAMMER").length,
      designers: participants.filter((p) => p.category === "DESIGNER").length,
    },
    teams: teams.map((t) => ({ ...t, issues: teamCompositionIssues(t.members, event.config.teams) })),
    unassigned: participants.filter((p) => !assigned.has(p.userId)),
    preview: formations.find((f) => f.status === "PREVIEW") ?? null,
    formations,
    changes: changes.map((c) => ({ ...c, fromTeam: c.fromTeamId ? (teamNames.get(c.fromTeamId) ?? "eski takım") : null, toTeam: c.toTeamId ? (teamNames.get(c.toTeamId) ?? "eski takım") : null })),
  };
}

/** Takım listesi (adlar) — etkinliğin tüm üyeleri görebilir. */
export async function listTeamNames(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "event.viewInternal");
  return db.team.findMany({
    where: { eventId, isActive: true },
    orderBy: { number: "asc" },
    select: { id: true, number: true, name: true, logoFileId: true, _count: { select: { members: { where: { isActive: true } } } } },
  });
}
