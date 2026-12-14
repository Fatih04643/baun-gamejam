import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { Prisma } from "@/generated/prisma/client";
import type { AwardKind } from "@/generated/prisma/enums";
import { assertWritable, findMyMembership, loadEvent, parseId } from "./jam.access";
import { rankEntries, validateJuryCriteria, weightedScore, type RankEntry } from "./jam.rules";
import { judgedVersionId } from "./games.service";

/**
 * Jüri değerlendirmesi (madde 13).
 *  - Jüri etkinlik bazlıdır (EventMember rolü JURY). Değerlendiren kişi DAİMA oturumdan alınır; bir jüri başka jürinin
 *    değerlendirmesini okuyamaz ve değiştiremez (kabul testi 14).
 *  - Kriter ağırlıklarının toplamı 100 olmalı; hatalı set reddedilir (kabul testi 15). Değerlendirme başladıktan sonra
 *    kriterler değiştirilemez.
 *  - Taslak kaydedilebilir; GÖNDERİLEN değerlendirme kilitlenir (yalnızca organizatör gerekçeyle yeniden açabilir).
 *  - Sonuçlar dondurulmuş sıralama olarak (AwardResult) planlanan zamanda veya organizatör onayıyla açıklanır.
 */

// ───────────────────────────── Kriterler ve ödül kategorileri ─────────────────────────────

const criterionSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,39}$/, "Anahtar küçük harf, rakam ve _ içermeli (ör. eglence)."),
  name: z.string().trim().min(2, "Kriter adı gerekli.").max(100),
  description: z.string().trim().max(500).default(""),
  minScore: z.coerce.number().int(),
  maxScore: z.coerce.number().int(),
  weight: z.coerce.number(),
});

export async function getJuryConfig(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "jury.manage");
  const [criteria, categories, evaluations, jam] = await Promise.all([
    db.juryCriterion.findMany({ where: { eventId, isActive: true }, orderBy: { order: "asc" } }),
    db.awardCategory.findMany({ where: { eventId }, orderBy: { order: "asc" }, include: { criterion: { select: { name: true, key: true } } } }),
    db.juryEvaluation.count({ where: { eventId } }),
    db.gameJam.findUnique({ where: { eventId }, select: { resultsPublishedAt: true } }),
  ]);
  return { criteria, categories, criteriaLocked: evaluations > 0, resultsPublished: !!jam?.resultsPublishedAt };
}

export async function saveJuryCriteria(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "jury.manage");
  const { criteria } = parseInput(z.object({ criteria: z.array(criterionSchema).min(1, "En az bir kriter olmalı.").max(12) }), input);
  const error = validateJuryCriteria(criteria);
  if (error) throw errors.validation(error);
  const event = await loadEvent(db, eventId);
  assertWritable(event);

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`jury:${eventId}`}))`;
    if (await tx.juryEvaluation.count({ where: { eventId } })) {
      throw errors.conflict("Değerlendirme başladı; kriterler artık değiştirilemez.");
    }
    const existing = await tx.juryCriterion.findMany({ where: { eventId }, select: { id: true, key: true } });
    const keep = new Set(criteria.map((c) => c.key));
    const removed = existing.filter((c) => !keep.has(c.key));
    if (removed.length) {
      if (await tx.awardCategory.count({ where: { criterionId: { in: removed.map((c) => c.id) } } })) {
        throw errors.conflict("Ödül kategorisinde kullanılan kriter kaldırılamaz; önce kategoriyi değiştirin.");
      }
      await tx.juryCriterion.deleteMany({ where: { id: { in: removed.map((c) => c.id) } } });
    }
    for (const [order, c] of criteria.entries()) {
      await tx.juryCriterion.upsert({
        where: { eventId_key: { eventId, key: c.key } },
        create: { ...c, eventId, order },
        update: { name: c.name, description: c.description, minScore: c.minScore, maxScore: c.maxScore, weight: c.weight, order, isActive: true },
      });
    }
    await writeAudit(tx, { actorId: actor.userId, eventId, action: "jury.criteriaSaved", entityType: "Event", entityId: eventId, metadata: { criteria: criteria.map((c) => `${c.key}:${c.weight}`) } });
  });
}

const categorySchema = z.object({
  name: z.string().trim().min(2, "Kategori adı gerekli.").max(100),
  kind: z.enum(["OVERALL", "CRITERION", "PUBLIC_FAVORITE"]),
  criterionKey: z.string().trim().optional().transform((v) => v || undefined),
  winners: z.coerce.number().int().min(1).max(10).default(1),
});

export async function saveAwardCategories(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "jury.manage");
  const { categories } = parseInput(z.object({ categories: z.array(categorySchema).min(1, "En az bir ödül kategorisi olmalı.").max(10) }), input);
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  await db.$transaction(async (tx) => {
    const jam = await tx.gameJam.findUnique({ where: { eventId }, select: { resultsPublishedAt: true } });
    if (jam?.resultsPublishedAt) throw errors.conflict("Sonuçlar açıklandı; kategoriler değiştirilemez.");
    const criteria = await tx.juryCriterion.findMany({ where: { eventId, isActive: true }, select: { id: true, key: true } });
    const rows = categories.map((c, order) => {
      if (c.kind === "CRITERION") {
        const criterion = criteria.find((x) => x.key === c.criterionKey);
        if (!criterion) throw errors.validation(`"${c.name}" için geçerli bir kriter seçin.`);
        return { eventId, name: c.name, kind: c.kind as AwardKind, criterionId: criterion.id, winners: c.winners, order };
      }
      return { eventId, name: c.name, kind: c.kind as AwardKind, criterionId: null, winners: c.winners, order };
    });
    await tx.awardCategory.deleteMany({ where: { eventId } });
    await tx.awardCategory.createMany({ data: rows });
    await writeAudit(tx, { actorId: actor.userId, eventId, action: "jury.categoriesSaved", entityType: "Event", entityId: eventId, metadata: { count: rows.length } });
  });
}

// ───────────────────────────── Jüri ekranı ─────────────────────────────

/** Değerlendirme yalnızca teslim süresi bittikten sonra ve sonuçlar açıklanmadan önce yapılabilir. */
async function evaluationWindow(client: Db, eventId: string) {
  const jam = await client.gameJam.findUnique({ where: { eventId }, select: { endsAt: true, resultsPublishedAt: true } });
  const now = new Date();
  return { jam, open: !!jam && now > jam.endsAt && !jam.resultsPublishedAt };
}

/** Jürinin değerlendireceği oyunlar ve KENDİ değerlendirme durumları. */
export async function listJuryGames(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "jury.evaluate");
  const { jam, open } = await evaluationWindow(db, eventId);
  const games = await db.game.findMany({
    where: { eventId, versions: { some: {} }, team: { isActive: true } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      genre: true,
      team: { select: { name: true } },
      evaluations: { where: { juryId: actor.userId }, select: { status: true, updatedAt: true } },
    },
  });
  return {
    open,
    endsAt: jam?.endsAt ?? null,
    resultsPublished: !!jam?.resultsPublishedAt,
    games: games.map((g) => ({ id: g.id, title: g.title, genre: g.genre, teamName: g.team.name, status: g.evaluations[0]?.status ?? null })),
  };
}

async function loadGameForJury(actor: Actor, eventId: string, gameId: string) {
  assertEventPermission(actor, eventId, "jury.evaluate");
  const game = await db.game.findFirst({ where: { id: parseId(gameId, "Oyun bulunamadı."), eventId, versions: { some: {} } }, select: { id: true, teamId: true } });
  if (!game) throw errors.notFound("Oyun bulunamadı.");
  // Çıkar çatışması: jüri aynı zamanda bu takımın üyesiyse değerlendiremez.
  const membership = await findMyMembership(db, actor, eventId);
  if (membership?.teamId === game.teamId) throw errors.forbidden("Kendi takımınızın oyununu değerlendiremezsiniz.");
  return game;
}

/** Jürinin bir oyun için KENDİ değerlendirmesi (başka jürinin puanları asla dönmez). */
export async function getMyEvaluation(actor: Actor, eventId: string, gameId: string) {
  const game = await loadGameForJury(actor, eventId, gameId);
  const [criteria, evaluation, window] = await Promise.all([
    db.juryCriterion.findMany({ where: { eventId, isActive: true }, orderBy: { order: "asc" } }),
    db.juryEvaluation.findUnique({ where: { gameId_juryId: { gameId: game.id, juryId: actor.userId } }, include: { scores: true } }),
    evaluationWindow(db, eventId),
  ]);
  return { criteria, evaluation, open: window.open, versionId: await judgedVersionId(db, game.id) };
}

/**
 * Değerlendirme kaydı. `submit` ise tüm kriterler ve yazılı geri bildirim zorunludur ve değerlendirme kilitlenir.
 * Satır kilidiyle aynı jürinin eşzamanlı iki isteği sıraya girer; gönderilmiş değerlendirme değiştirilemez.
 */
export async function saveEvaluation(actor: Actor, eventId: string, gameId: string, input: unknown) {
  const game = await loadGameForJury(actor, eventId, gameId);
  const data = parseInput(
    z.object({
      scores: z.record(z.string(), z.union([z.coerce.number().int("Puanlar tam sayı olmalı."), z.literal("")])),
      feedback: z.string().trim().max(5000).default(""),
      submit: z.boolean().default(false),
    }),
    input,
  );
  const event = await loadEvent(db, eventId);
  assertWritable(event);

  return db.$transaction(async (tx) => {
    const window = await evaluationWindow(tx, eventId);
    if (!window.open) throw errors.conflict(window.jam?.resultsPublishedAt ? "Sonuçlar açıklandı; değerlendirme kapalı." : "Değerlendirme teslim süresi bittikten sonra açılır.");
    const criteria = await tx.juryCriterion.findMany({ where: { eventId, isActive: true } });
    if (!criteria.length) throw errors.conflict("Jüri kriterleri tanımlanmamış.");

    const scores: Array<{ criterionId: string; score: number }> = [];
    for (const c of criteria) {
      const raw = data.scores[c.id];
      if (raw === undefined || raw === "") continue;
      if (raw < c.minScore || raw > c.maxScore) throw errors.validation(`"${c.name}" puanı ${c.minScore}–${c.maxScore} arasında olmalı.`);
      scores.push({ criterionId: c.id, score: raw });
    }
    if (Object.keys(data.scores).some((id) => !criteria.some((c) => c.id === id))) throw errors.validation("Bilinmeyen kriter.");
    if (data.submit) {
      if (scores.length !== criteria.length) throw errors.validation("Göndermeden önce tüm kriterleri puanlayın.");
      if (data.feedback.length < 10) throw errors.validation("Takıma en az 10 karakterlik yazılı geri bildirim yazın.", { feedback: ["Geri bildirim gerekli."] });
    }

    await tx.juryEvaluation.upsert({
      where: { gameId_juryId: { gameId: game.id, juryId: actor.userId } },
      create: { eventId, gameId: game.id, juryId: actor.userId },
      update: {},
    });
    const current = (await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT "id", "status" FROM "JuryEvaluation" WHERE "gameId" = ${game.id}::uuid AND "juryId" = ${actor.userId}::uuid FOR UPDATE`)[0]!;
    if (current.status === "SUBMITTED") throw errors.conflict("Gönderilmiş değerlendirme değiştirilemez.");

    await tx.juryScore.deleteMany({ where: { evaluationId: current.id } });
    if (scores.length) await tx.juryScore.createMany({ data: scores.map((s) => ({ ...s, evaluationId: current.id })) });
    await tx.juryEvaluation.update({
      where: { id: current.id },
      data: {
        feedback: data.feedback,
        versionId: await judgedVersionId(tx, game.id),
        ...(data.submit ? { status: "SUBMITTED", submittedAt: new Date() } : {}),
      },
    });
    if (data.submit) {
      await writeAudit(tx, { actorId: actor.userId, eventId, action: "jury.evaluationSubmitted", entityType: "JuryEvaluation", entityId: current.id, metadata: { gameId: game.id } });
    }
    return { submitted: data.submit };
  });
}

/** Organizatör gönderilmiş bir değerlendirmeyi gerekçeyle yeniden açabilir (sonuçlar açıklanmadan önce). */
export async function reopenEvaluation(actor: Actor, eventId: string, evaluationId: string, input: unknown) {
  assertEventPermission(actor, eventId, "jury.manage");
  const { reason } = parseInput(z.object({ reason: z.string().trim().min(10, "Gerekçe en az 10 karakter.").max(500) }), input);
  await db.$transaction(async (tx) => {
    const { jam } = await evaluationWindow(tx, eventId);
    if (jam?.resultsPublishedAt) throw errors.conflict("Sonuçlar açıklandı; değerlendirmeler yeniden açılamaz.");
    const { count } = await tx.juryEvaluation.updateMany({
      where: { id: parseId(evaluationId), eventId, status: "SUBMITTED" },
      data: { status: "DRAFT", submittedAt: null },
    });
    if (count !== 1) throw errors.notFound("Gönderilmiş değerlendirme bulunamadı.");
    await writeAudit(tx, { actorId: actor.userId, eventId, action: "jury.evaluationReopened", entityType: "JuryEvaluation", entityId: evaluationId, metadata: { reason } });
  });
}

// ───────────────────────────── Takip ve sonuçlar ─────────────────────────────

/** Eksik değerlendirme takibi: oyun × jüri matrisi. */
export async function getJuryProgress(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "jury.manage");
  const [jury, games, evaluations] = await Promise.all([
    db.eventMember.findMany({ where: { eventId, role: "JURY", isActive: true }, select: { user: { select: { id: true, fullName: true } } }, orderBy: { user: { fullName: "asc" } } }),
    db.game.findMany({ where: { eventId, versions: { some: {} }, team: { isActive: true } }, select: { id: true, title: true, team: { select: { name: true } } }, orderBy: { title: "asc" } }),
    db.juryEvaluation.findMany({ where: { eventId }, select: { id: true, gameId: true, juryId: true, status: true } }),
  ]);
  const rows = games.map((g) => ({
    game: g,
    cells: jury.map((j) => {
      const e = evaluations.find((x) => x.gameId === g.id && x.juryId === j.user.id);
      return { juryId: j.user.id, evaluationId: e?.id ?? null, status: e?.status ?? null };
    }),
  }));
  const missing = rows.reduce((n, r) => n + r.cells.filter((c) => c.status !== "SUBMITTED").length, 0);
  return { jury: jury.map((j) => j.user), rows, missing };
}

type ComputedCategory = {
  id: string;
  name: string;
  kind: AwardKind;
  winners: number;
  ranking: Array<RankEntry & { rank: number; title: string; teamName: string }>;
};

/**
 * Nihai puan = gönderilmiş değerlendirmelerin ağırlıklı puan ortalaması (0–100).
 * Eşitlik bozucular sırasıyla: en yüksek ağırlıklı kriterden başlayarak kriter ortalamaları, halk oyu, daha erken kesin teslim.
 */
async function computeResults(client: Db, eventId: string): Promise<ComputedCategory[]> {
  const [criteria, categories, games] = await Promise.all([
    client.juryCriterion.findMany({ where: { eventId, isActive: true }, orderBy: [{ weight: "desc" }, { order: "asc" }] }),
    client.awardCategory.findMany({ where: { eventId }, orderBy: { order: "asc" } }),
    client.game.findMany({
      where: { eventId, versions: { some: {} }, team: { isActive: true } },
      select: {
        id: true,
        title: true,
        finalizedAt: true,
        team: { select: { name: true } },
        versions: { orderBy: { number: "desc" }, take: 1, select: { createdAt: true } },
        evaluations: { where: { status: "SUBMITTED" }, select: { scores: { select: { criterionId: true, score: true } } } },
        _count: { select: { votes: { where: { confirmedAt: { not: null } } } } },
      },
    }),
  ]);

  const stats = games.map((g) => {
    const perEval = g.evaluations.map((e) => new Map(e.scores.map((s) => [s.criterionId, s.score])));
    const finals = perEval.map((m) => weightedScore(criteria, m)).filter((x): x is number => x !== null);
    const criterionAvg = (cId: string) => {
      const c = criteria.find((x) => x.id === cId)!;
      const values = perEval.map((m) => m.get(cId)).filter((v): v is number => v !== undefined);
      return values.length ? Math.round((values.reduce((a, b) => a + (b - c.minScore) / (c.maxScore - c.minScore), 0) / values.length) * 100 * 1000) / 1000 : 0;
    };
    return {
      gameId: g.id,
      title: g.title,
      teamName: g.team.name,
      evaluated: finals.length,
      final: finals.length ? Math.round((finals.reduce((a, b) => a + b, 0) / finals.length) * 1000) / 1000 : 0,
      criterionScores: criteria.map((c) => criterionAvg(c.id)),
      criterionAvg,
      votes: g._count.votes,
      submittedAt: g.finalizedAt ?? g.versions[0]?.createdAt ?? null,
    };
  });

  return categories.map((cat) => {
    const pool = cat.kind === "PUBLIC_FAVORITE" ? stats : stats.filter((s) => s.evaluated > 0);
    const entries = pool.map((s) => {
      const base = { gameId: s.gameId, submittedAt: s.submittedAt, title: s.title, teamName: s.teamName };
      if (cat.kind === "PUBLIC_FAVORITE") return { ...base, score: s.votes, tieBreakers: [s.final] };
      if (cat.kind === "CRITERION") return { ...base, score: s.criterionAvg(cat.criterionId!), tieBreakers: [s.final] };
      return { ...base, score: s.final, tieBreakers: [...s.criterionScores, s.votes] };
    });
    const ranked = rankEntries(entries).map((r) => ({ ...r, title: entries.find((e) => e.gameId === r.gameId)!.title, teamName: entries.find((e) => e.gameId === r.gameId)!.teamName }));
    return { id: cat.id, name: cat.name, kind: cat.kind, winners: cat.winners, ranking: ranked };
  });
}

export async function getResultsPreview(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "jury.manage");
  return computeResults(db, eventId);
}

/**
 * Sonuçları açıklar: sıralamalar AwardResult olarak dondurulur. `actor` null ise zamanlanmış iş tarafından.
 * GameJam satırı kilitlenir; iki eşzamanlı çağrıdan yalnızca biri açıklar.
 */
export async function publishResults(actor: Actor | null, eventId: string) {
  if (actor) assertEventPermission(actor, eventId, "jury.manage");
  return db.$transaction(
    async (tx) => {
      const jam = (await tx.$queryRaw<{ id: string; endsAt: Date; resultsPublishedAt: Date | null }[]>`
        SELECT "id", "endsAt", "resultsPublishedAt" FROM "GameJam" WHERE "eventId" = ${eventId}::uuid FOR UPDATE`)[0];
      if (!jam) throw errors.notFound("Game Jam tanımlı değil.");
      if (jam.resultsPublishedAt) throw errors.conflict("Sonuçlar zaten açıklandı.");
      if (new Date() <= jam.endsAt) throw errors.conflict("Sonuçlar teslim süresi bittikten sonra açıklanabilir.");
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true, slug: true, status: true } });
      if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");

      const results = await computeResults(tx, eventId);
      if (!results.length) throw errors.conflict("Önce ödül kategorilerini tanımlayın.");
      for (const cat of results) {
        if (cat.ranking.length) {
          await tx.awardResult.createMany({
            data: cat.ranking.map((r) => ({ categoryId: cat.id, gameId: r.gameId, rank: r.rank, score: new Prisma.Decimal(r.score.toFixed(3)) })),
          });
        }
      }
      const now = new Date();
      await tx.gameJam.update({ where: { id: jam.id }, data: { resultsPublishedAt: now } });

      const recipients = await tx.eventMember.findMany({
        where: { eventId, isActive: true, user: { isActive: true } },
        select: { user: { select: { email: true } } },
        distinct: ["userId"],
      });
      const content = emailTemplates.resultsPublished({ eventName: event.name, link: `${getEnv().APP_URL}/etkinlik/${event.slug}/oyunlar` });
      for (const r of recipients) await enqueueEmail(tx, { to: r.user.email, eventId, entityType: "GameJam", entityId: jam.id, content });

      await writeAudit(tx, {
        actorId: actor?.userId ?? null,
        eventId,
        action: "jury.resultsPublished",
        entityType: "GameJam",
        entityId: jam.id,
        metadata: { scheduled: !actor, categories: results.map((c) => ({ name: c.name, winners: c.ranking.filter((r) => r.rank <= c.winners).map((r) => r.title) })) },
      });
      return { publishedAt: now };
    },
    { timeout: 60_000 },
  );
}

/** Arka plan işi: zamanı gelen sonuçları açıklar. */
export async function publishScheduledResults(now = new Date()) {
  const due = await db.gameJam.findMany({
    where: { resultsPublishedAt: null, resultsPublishAt: { lte: now }, endsAt: { lt: now }, event: { status: "PUBLISHED" } },
    select: { eventId: true },
  });
  let published = 0;
  for (const jam of due) {
    try {
      await publishResults(null, jam.eventId);
      published++;
    } catch (error) {
      // Başka bir süreç önce açıkladıysa veya kategori yoksa sessizce geçilir; diğer hatalar loglanır.
      if (!(error && typeof error === "object" && "code" in error && (error as { code: string }).code === "CONFLICT")) throw error;
    }
  }
  return published;
}

/** Herkese açık sonuçlar — yalnızca açıklandıktan sonra, dondurulmuş haliyle. */
export async function getPublicResults(eventId: string) {
  const jam = await db.gameJam.findUnique({ where: { eventId }, select: { resultsPublishedAt: true } });
  if (!jam?.resultsPublishedAt) return null;
  const categories = await db.awardCategory.findMany({
    where: { eventId },
    orderBy: { order: "asc" },
    select: {
      id: true,
      name: true,
      kind: true,
      winners: true,
      results: { orderBy: { rank: "asc" }, select: { rank: true, score: true, game: { select: { slug: true, title: true, publishedAt: true, team: { select: { name: true } } } } } },
    },
  });
  return {
    publishedAt: jam.resultsPublishedAt,
    categories: categories.map((c) => ({ ...c, results: c.results.map((r) => ({ ...r, score: Number(r.score) })) })),
  };
}

/** Takımın aldığı yazılı geri bildirimler (sonuçlar açıklandıktan sonra, jüri adı olmadan). */
export async function getTeamFeedback(actor: Actor, eventId: string) {
  const membership = await findMyMembership(db, actor, eventId);
  if (!membership) throw errors.notFound("Takım bulunamadı.");
  const jam = await db.gameJam.findUnique({ where: { eventId }, select: { resultsPublishedAt: true } });
  if (!jam?.resultsPublishedAt) return null;
  return db.juryEvaluation.findMany({
    where: { eventId, status: "SUBMITTED", game: { teamId: membership.teamId } },
    select: { feedback: true, submittedAt: true },
    orderBy: { submittedAt: "asc" },
  });
}
