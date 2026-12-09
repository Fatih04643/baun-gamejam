import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { getObject } from "@/server/storage";
import { getGithubSummary } from "@/server/integrations/github";
import { Prisma, type ParticipantCategory } from "@/generated/prisma/client";
import { parseEventSettings } from "../events/event-settings";
import { parseGithubUsername } from "./applications.rules";
import { applyBonuses, computeBaseScore, csvCell, rankCategory, validateWeights } from "./evaluation.rules";

/**
 * Organizatör tarafı: başvuru listesi, inceleme, bağımsız puanlama, özel notlar, sıralama,
 * asil/yedek liste ve gerekçeli manuel kararlar. Her fonksiyon önce yetkiyi doğrular ve
 * kayıtları DAİMA eventId ile kapsamlar (başka etkinliğin başvurusu "bulunamadı" döner).
 */

async function loadEvent(client: Db, eventId: string) {
  const event = await client.event.findUnique({
    where: { id: eventId },
    select: { id: true, name: true, status: true, settings: true, decisionsPublishedAt: true },
  });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  return event;
}

function assertDecisionsOpen(event: { status: string; decisionsPublishedAt: Date | null }) {
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
  if (event.decisionsPublishedAt) throw errors.conflict("Sonuçlar açıklandıktan sonra puan ve kararlar değiştirilemez.");
}

async function findApplicationInEvent(client: Db, eventId: string, applicationId: string) {
  const app = await client.application.findFirst({ where: { id: applicationId, eventId } });
  if (!app) throw errors.notFound("Başvuru bulunamadı.");
  return app;
}

// ───────────────────────────── Liste ─────────────────────────────

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(100).default(25),
  category: z.enum(["PROGRAMMER", "DESIGNER"]).optional().catch(undefined),
  status: z.enum(["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "WAITLISTED", "REJECTED", "WITHDRAWN"]).optional().catch(undefined),
  classYear: z.coerce.number().int().min(1).max(6).optional().catch(undefined),
  facultyId: z.uuid().optional().catch(undefined),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["score", "submittedAt", "name", "gpa"]).default("score").catch("score"),
});
export type ApplicationListQuery = z.input<typeof listQuerySchema>;

export async function listApplications(actor: Actor, eventId: string, rawQuery: unknown) {
  assertEventPermission(actor, eventId, "application.list");
  const query = parseInput(listQuerySchema, rawQuery ?? {});

  const where: Prisma.ApplicationWhereInput = {
    eventId,
    ...(query.category && { category: query.category }),
    ...(query.status && { status: query.status }),
    ...(query.classYear && { classYear: query.classYear }),
    ...(query.facultyId && { facultyId: query.facultyId }),
    ...(query.q && {
      OR: [
        { fullName: { contains: query.q, mode: "insensitive" } },
        { studentNumber: { startsWith: query.q } },
        { email: { contains: query.q.toLowerCase() } },
      ],
    }),
  };

  const orderBy: Prisma.ApplicationOrderByWithRelationInput[] =
    query.sort === "score"
      ? [{ computedScore: { sort: "desc", nulls: "last" } }, { submittedAt: "asc" }]
      : query.sort === "name"
        ? [{ fullName: "asc" }]
        : query.sort === "gpa"
          ? [{ gpa: "desc" }]
          : [{ submittedAt: "asc" }];

  const [total, items] = await Promise.all([
    db.application.count({ where }),
    db.application.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        fullName: true,
        studentNumber: true,
        classYear: true,
        gpa: true,
        category: true,
        status: true,
        computedScore: true,
        previouslyRejectedCount: true,
        isManualDecision: true,
        submittedAt: true,
        faculty: { select: { name: true } },
        department: { select: { name: true } },
        scores: { where: { scorerId: actor.userId }, select: { id: true }, take: 1 },
      },
    }),
  ]);

  return {
    query,
    total,
    pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
    items: items.map(({ scores, gpa, computedScore, ...rest }) => ({
      ...rest,
      gpa: gpa.toString(),
      computedScore: computedScore?.toString() ?? null,
      scoredByMe: scores.length > 0,
    })),
  };
}

// ───────────────────────────── Detay ─────────────────────────────

export async function getApplicationDetail(actor: Actor, eventId: string, applicationId: string) {
  assertEventPermission(actor, eventId, "application.list");
  const event = await loadEvent(db, eventId);

  const app = await db.application.findFirst({
    where: { id: applicationId, eventId },
    include: {
      faculty: { select: { name: true } },
      department: { select: { name: true } },
      transcript: { select: { id: true, originalName: true, sizeBytes: true } },
      invitation: true,
      decidedBy: { select: { fullName: true } },
    },
  });
  if (!app) throw errors.notFound("Başvuru bulunamadı.");

  const username = parseGithubUsername(app.githubUrl);
  const [criteria, myScores, scorers, myNotes, previousApplications, fieldConfigs, github] = await Promise.all([
    db.evaluationCriterion.findMany({ where: { eventId, isActive: true }, orderBy: { order: "asc" } }),
    db.applicationScore.findMany({ where: { applicationId, scorerId: actor.userId } }),
    db.applicationScore.groupBy({ by: ["scorerId"], where: { applicationId } }),
    db.applicationNote.findMany({ where: { applicationId, authorId: actor.userId }, orderBy: { createdAt: "desc" } }),
    db.application.findMany({
      where: { studentNumber: app.studentNumber, eventId: { not: eventId } },
      select: { id: true, status: true, submittedAt: true, event: { select: { name: true, year: true } } },
      orderBy: { submittedAt: "desc" },
    }),
    db.applicationFieldConfig.findMany({ where: { eventId }, orderBy: { order: "asc" } }),
    username ? getGithubSummary(username) : Promise.resolve(null),
  ]);

  return {
    event: { id: event.id, name: event.name, decisionsPublished: !!event.decisionsPublishedAt, status: event.status },
    application: { ...app, gpa: app.gpa.toString(), computedScore: app.computedScore?.toString() ?? null },
    criteria: criteria.map((c) => ({ ...c, weight: Number(c.weight) })),
    myScores: Object.fromEntries(myScores.map((s) => [s.criterionId, Number(s.score)])),
    scorerCount: scorers.length,
    myNotes,
    previousApplications,
    fieldConfigs,
    github,
    canViewTranscript: hasEventPermission(actor, eventId, "application.viewTranscript"),
  };
}

// ───────────────────────────── Puan ve not ─────────────────────────────

const scoreSchema = z.object({
  scores: z.record(z.uuid(), z.coerce.number({ error: "Puan sayı olmalı." })),
});

/**
 * Organizatör yalnızca KENDİ puanını kaydeder: scorerId oturumdaki kullanıcıdan alınır, istemciden alınmaz.
 * (Başka birinin puanını değiştirmek bu yüzden yapısal olarak mümkün değildir.)
 */
export async function scoreApplication(actor: Actor, eventId: string, applicationId: string, input: unknown) {
  assertEventPermission(actor, eventId, "application.score");
  const { scores } = parseInput(scoreSchema, input);

  await db.$transaction(async (tx) => {
    assertDecisionsOpen(await loadEvent(tx, eventId));
    const app = await findApplicationInEvent(tx, eventId, applicationId);
    if (app.status === "WITHDRAWN") throw errors.conflict("Geri çekilmiş başvuru puanlanamaz.");

    const criteria = await tx.evaluationCriterion.findMany({ where: { eventId, isActive: true } });
    const byId = new Map(criteria.map((c) => [c.id, c]));
    const fieldErrors: Record<string, string[]> = {};
    for (const [criterionId, score] of Object.entries(scores)) {
      const c = byId.get(criterionId);
      if (!c) fieldErrors[criterionId] = ["Geçersiz kriter."];
      else if (score < c.minScore || score > c.maxScore) fieldErrors[criterionId] = [`${c.minScore}–${c.maxScore} arasında olmalı.`];
    }
    if (Object.keys(fieldErrors).length) throw errors.validation("Puanları kontrol edin.", fieldErrors);

    for (const [criterionId, score] of Object.entries(scores)) {
      await tx.applicationScore.upsert({
        where: { applicationId_criterionId_scorerId: { applicationId, criterionId, scorerId: actor.userId } },
        create: { applicationId, criterionId, scorerId: actor.userId, score },
        update: { score },
      });
    }
    if (app.status === "SUBMITTED") {
      await tx.application.update({ where: { id: applicationId }, data: { status: "UNDER_REVIEW" } });
    }
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "application.scored",
      entityType: "Application",
      entityId: applicationId,
      metadata: { criteria: Object.keys(scores).length },
    });
  });
}

const noteSchema = z.object({ body: z.string().trim().min(1, "Not boş olamaz.").max(2000) });

export async function addNote(actor: Actor, eventId: string, applicationId: string, input: unknown) {
  assertEventPermission(actor, eventId, "application.score");
  const { body } = parseInput(noteSchema, input);
  await findApplicationInEvent(db, eventId, applicationId);
  await db.applicationNote.create({ data: { applicationId, authorId: actor.userId, body } });
}

// ───────────────────────────── Kriterler ─────────────────────────────

const criteriaSchema = z.object({
  criteria: z
    .array(
      z
        .object({
          key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,39}$/, "Anahtar küçük harf/rakam/alt çizgi olmalı."),
          name: z.string().trim().min(2).max(100),
          weight: z.coerce.number(),
          minScore: z.coerce.number().int().min(0).max(100),
          maxScore: z.coerce.number().int().min(1).max(100),
        })
        .refine((c) => c.maxScore > c.minScore, { path: ["maxScore"], message: "En yüksek puan en düşükten büyük olmalı." }),
    )
    .min(1)
    .max(20),
});

export async function updateCriteria(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "event.update");
  const { criteria } = parseInput(criteriaSchema, input);

  const weightProblem = validateWeights(criteria.map((c) => c.weight));
  if (weightProblem) throw errors.validation(weightProblem);
  if (new Set(criteria.map((c) => c.key)).size !== criteria.length) throw errors.validation("Kriter anahtarları benzersiz olmalı.");

  await db.$transaction(async (tx) => {
    assertDecisionsOpen(await loadEvent(tx, eventId));
    const keys = criteria.map((c) => c.key);
    // Puan verilmiş kriterler silinmez, pasifleştirilir (geçmiş puanlar korunur).
    await tx.evaluationCriterion.updateMany({ where: { eventId, key: { notIn: keys } }, data: { isActive: false } });
    for (const [order, c] of criteria.entries()) {
      await tx.evaluationCriterion.upsert({
        where: { eventId_key: { eventId, key: c.key } },
        create: { eventId, ...c, order, isActive: true },
        update: { ...c, order, isActive: true },
      });
    }
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "evaluation.criteriaUpdated",
      entityType: "Event",
      entityId: eventId,
      metadata: { criteria: criteria.map((c) => ({ key: c.key, weight: c.weight })) },
    });
  });
}

export async function getCriteria(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "application.list");
  const criteria = await db.evaluationCriterion.findMany({ where: { eventId, isActive: true }, orderBy: { order: "asc" } });
  return criteria.map((c) => ({ ...c, weight: Number(c.weight) }));
}

// ───────────────────────────── Sıralama ve seçim ─────────────────────────────

/** Tüm başvuruların ağırlıklı puanını yeniden hesaplar ve kaydeder. */
export async function recomputeScores(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "application.decide");

  return db.$transaction(
    async (tx) => {
      const event = await loadEvent(tx, eventId);
      assertDecisionsOpen(event);
      const settings = parseEventSettings(event.settings);
      const criteria = (await tx.evaluationCriterion.findMany({ where: { eventId } })).map((c) => ({
        id: c.id,
        weight: Number(c.weight),
        minScore: c.minScore,
        maxScore: c.maxScore,
        isActive: c.isActive,
      }));
      const apps = await tx.application.findMany({
        where: { eventId, status: { not: "WITHDRAWN" } },
        select: {
          id: true,
          classYear: true,
          previouslyRejectedCount: true,
          scores: { select: { criterionId: true, scorerId: true, score: true } },
        },
      });

      for (const app of apps) {
        const base = computeBaseScore(
          criteria,
          app.scores.map((s) => ({ ...s, score: Number(s.score) })),
        );
        const final = applyBonuses(base, app, settings.selection);
        await tx.application.update({
          where: { id: app.id },
          data: { computedScore: final === null ? null : new Prisma.Decimal(final.toFixed(3)) },
        });
      }
      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "evaluation.scoresRecomputed",
        entityType: "Event",
        entityId: eventId,
        metadata: { applications: apps.length },
      });
      return { count: apps.length };
    },
    { timeout: 30_000 },
  );
}

async function buildProposal(client: Db, eventId: string) {
  const event = await loadEvent(client, eventId);
  const settings = parseEventSettings(event.settings);
  const [quotas, apps] = await Promise.all([
    client.eventQuota.findMany({ where: { eventId } }),
    client.application.findMany({
      where: { eventId },
      select: {
        id: true,
        fullName: true,
        studentNumber: true,
        classYear: true,
        category: true,
        status: true,
        computedScore: true,
        previouslyRejectedCount: true,
        isManualDecision: true,
        decisionReason: true,
        submittedAt: true,
      },
    }),
  ]);

  const categories: ParticipantCategory[] = ["PROGRAMMER", "DESIGNER"];
  const proposal = categories.map((category) => {
    const quota = quotas.find((q) => q.category === category) ?? { seats: 0, waitlistSize: 0 };
    const candidates = apps.filter((a) => a.category === category);
    const result = rankCategory(
      candidates.map((a) => ({ ...a, score: a.computedScore === null ? null : Number(a.computedScore) })),
      quota.seats,
      quota.waitlistSize,
      settings.selection.priorityClassYears,
    );
    const byId = new Map(candidates.map((a) => [a.id, { ...a, computedScore: a.computedScore?.toString() ?? null }]));
    const pick = (ids: string[]) => ids.map((id) => byId.get(id)!);
    return {
      category,
      seats: quota.seats,
      waitlistSize: quota.waitlistSize,
      accepted: pick(result.accepted),
      waitlisted: pick(result.waitlisted),
      rejected: pick(result.rejected),
      unscored: candidates.filter((a) => a.computedScore === null && a.status !== "WITHDRAWN").length,
    };
  });
  return { event, proposal };
}

export async function getSelectionPreview(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "application.decide");
  const { event, proposal } = await buildProposal(db, eventId);
  return { decisionsPublishedAt: event.decisionsPublishedAt, eventStatus: event.status, proposal };
}

/** Önerilen asil/yedek/red listesini başvurulara uygular (manuel kararlar korunur). */
export async function applySelection(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "application.decide");

  await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const { event, proposal } = await buildProposal(tx, eventId);
      assertDecisionsOpen(event);
      const now = new Date();
      const auto = { isManualDecision: false, decidedById: actor.userId, decidedAt: now };
      for (const p of proposal) {
        const ids = (list: { id: string; isManualDecision: boolean }[]) => list.filter((a) => !a.isManualDecision).map((a) => a.id);
        await tx.application.updateMany({ where: { id: { in: ids(p.accepted) } }, data: { status: "ACCEPTED", ...auto } });
        await tx.application.updateMany({ where: { id: { in: ids(p.waitlisted) } }, data: { status: "WAITLISTED", ...auto } });
        await tx.application.updateMany({ where: { id: { in: ids(p.rejected) } }, data: { status: "REJECTED", ...auto } });
      }
      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "selection.applied",
        entityType: "Event",
        entityId: eventId,
        metadata: Object.fromEntries(
          proposal.map((p) => [p.category, { accepted: p.accepted.length, waitlisted: p.waitlisted.length, rejected: p.rejected.length }]),
        ),
      });
    },
    { timeout: 30_000 },
  );
}

const manualDecisionSchema = z.object({
  status: z.enum(["ACCEPTED", "WAITLISTED", "REJECTED", "SUBMITTED"]),
  reason: z.string().trim().min(10, "Gerekçe en az 10 karakter olmalı.").max(1000),
});

/** Gerekçeli manuel karar. "SUBMITTED" seçilirse manuel karar kaldırılır ve otomatik sıralamaya döner. */
export async function setManualDecision(actor: Actor, eventId: string, applicationId: string, input: unknown) {
  assertEventPermission(actor, eventId, "application.decide");
  const { status, reason } = parseInput(manualDecisionSchema, input);

  await db.$transaction(async (tx) => {
    assertDecisionsOpen(await loadEvent(tx, eventId));
    const app = await findApplicationInEvent(tx, eventId, applicationId);
    if (app.status === "WITHDRAWN") throw errors.conflict("Geri çekilmiş başvuru için karar verilemez.");
    const manual = status !== "SUBMITTED";
    await tx.application.update({
      where: { id: applicationId },
      data: {
        status,
        isManualDecision: manual,
        decisionReason: manual ? reason : null,
        decidedById: actor.userId,
        decidedAt: new Date(),
      },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "application.manualDecision",
      entityType: "Application",
      entityId: applicationId,
      metadata: { from: app.status, to: status, reason },
    });
  });
}

// ───────────────────────────── Dışa aktarma ve transkript ─────────────────────────────

const STATUS_TR: Record<string, string> = {
  SUBMITTED: "Gönderildi",
  UNDER_REVIEW: "İnceleniyor",
  ACCEPTED: "Asil",
  WAITLISTED: "Yedek",
  REJECTED: "Red",
  WITHDRAWN: "Geri çekildi",
};

export async function exportApplicationsCsv(actor: Actor, eventId: string): Promise<string> {
  assertEventPermission(actor, eventId, "application.export");
  const apps = await db.application.findMany({
    where: { eventId },
    orderBy: [{ category: "asc" }, { computedScore: { sort: "desc", nulls: "last" } }],
    include: { faculty: { select: { name: true } }, department: { select: { name: true } }, invitation: { select: { status: true } } },
  });

  const header = ["Ad Soyad", "Öğrenci No", "E-posta", "Telefon", "Fakülte", "Bölüm", "Sınıf", "GNO", "Kategori", "Durum", "Puan", "Önceki ret", "Manuel karar gerekçesi", "Davet", "Başvuru tarihi"];
  const lines = apps.map((a) =>
    [
      a.fullName,
      a.studentNumber,
      a.email,
      a.phone,
      a.faculty.name,
      a.department.name,
      a.classYear,
      a.gpa.toString(),
      a.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı",
      STATUS_TR[a.status],
      a.computedScore?.toString() ?? "",
      a.previouslyRejectedCount,
      a.decisionReason ?? "",
      a.invitation?.status ?? "",
      a.submittedAt.toISOString(),
    ]
      .map(csvCell)
      .join(";"),
  );

  await writeAudit(db, {
    actorId: actor.userId,
    eventId,
    action: "application.exported",
    entityType: "Event",
    entityId: eventId,
    metadata: { rows: apps.length },
  });
  // Excel'in Türkçe karakterleri doğru açması için UTF-8 BOM ve ";" ayırıcı.
  return "﻿" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
}

/**
 * Transkript indirme: yalnızca başvurunun ait olduğu etkinlikte yetkisi olan kişi.
 * Yetkisizse "bulunamadı" döner (dosyanın varlığı bile açığa çıkmaz — IDOR koruması, kabul testi 06).
 */
export async function getTranscriptForDownload(actor: Actor, fileId: string) {
  const parsed = z.uuid().safeParse(fileId);
  if (!parsed.success) throw errors.notFound("Dosya bulunamadı.");

  const file = await db.storedFile.findFirst({
    where: { id: parsed.data, purpose: "TRANSCRIPT", deletedAt: null },
    include: { transcriptOf: { select: { id: true, eventId: true } } },
  });
  if (!file?.transcriptOf || !hasEventPermission(actor, file.transcriptOf.eventId, "application.viewTranscript")) {
    throw errors.notFound("Dosya bulunamadı.");
  }

  await writeAudit(db, {
    actorId: actor.userId,
    eventId: file.transcriptOf.eventId,
    action: "application.transcriptViewed",
    entityType: "Application",
    entityId: file.transcriptOf.id,
  });
  return { buffer: await getObject(file.storageKey), mimeType: file.mimeType, originalName: file.originalName };
}
