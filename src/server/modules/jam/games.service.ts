import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";
import {
  assertWritable,
  findMyMembership,
  loadEvent,
  parseId,
  requireMyTeam,
} from "./jam.access";
import { canSubmitAt, slugify } from "./jam.rules";
import {
  createPlayToken,
  extractHtml5Build,
  storeBuildFiles,
} from "./build-archive";

/**
 * Oyun teslim ve yayınlama (madde 12).
 *  - Her takımın tek oyun kaydı; teslimler değişmeyen, numaralı sürümler olarak eklenir (sürüm geçmişi).
 *  - Sürüm ekleme, bilgi düzenleme ve kesinleştirme yalnızca yarışma süresince (başlangıç ≤ şimdi ≤ son tarih) yapılır;
 *    son tarihten sonra takımın her türlü değişikliği reddedilir (kabul testi 13). Kontrol transaction içinde,
 *    GameJam satırı kilitlenerek yapılır (son anda gelen süre uzatmasıyla yarışmaz).
 *  - Jüriye kesinleştirilmiş sürüm, yoksa son tarihten önceki en son sürüm sunulur.
 *  - Yayın organizatör onayıyla; yayınlanan oyunun kalıcı sayfası olur.
 */

const httpUrl = (label: string) =>
  z.preprocess(
    (v) => v ?? "",
    z
      .string()
      .trim()
      .max(300)
      .refine((v) => {
        if (!v) return true;
        try {
          return ["http:", "https:"].includes(new URL(v).protocol);
        } catch {
          return false;
        }
      }, `${label} geçerli bir http(s) bağlantısı olmalı.`)
      .transform((v) => v || null),
  );

/** Yarışma penceresinde olunduğunu transaction içinde doğrular (GameJam satırı paylaşımlı kilitlenir). */
async function assertSubmissionOpen(tx: Db, eventId: string) {
  const jam = (
    await tx.$queryRaw<{ startsAt: Date; endsAt: Date }[]>`
    SELECT "startsAt", "endsAt" FROM "GameJam" WHERE "eventId" = ${eventId}::uuid FOR SHARE`
  )[0];
  if (!jam) throw errors.conflict("Game Jam takvimi henüz tanımlanmadı.");
  const now = new Date();
  if (now < jam.startsAt) throw errors.conflict("Yarışma henüz başlamadı.");
  if (!canSubmitAt(jam, now))
    throw errors.conflict(
      "Teslim süresi doldu. Son tarihten sonra teslim ve değişiklik yapılamaz.",
    );
  return jam;
}

async function loadTeamGame(tx: Db, eventId: string, teamId: string) {
  return tx.game
    .findUnique({
      where: { teamId },
      select: {
        id: true,
        eventId: true,
        slug: true,
        coverFileId: true,
        finalVersionId: true,
        publishedAt: true,
      },
    })
    .then((g) => {
      if (g && g.eventId !== eventId) throw errors.notFound("Oyun bulunamadı.");
      return g;
    });
}

async function uniqueSlug(tx: Db, title: string) {
  const base = slugify(title) || "oyun";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    if (
      !(await tx.game.findUnique({
        where: { slug: candidate },
        select: { id: true },
      }))
    )
      return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

const infoSchema = z.object({
  title: z.string().trim().min(2, "Oyun adı gerekli.").max(120),
  description: z.string().trim().max(5000).default(""),
  genre: z.string().trim().max(60).default(""),
  engine: z.string().trim().max(60).default(""),
  technologies: z.string().trim().max(300).default(""),
  instructions: z.string().trim().max(5000).default(""),
  videoUrl: httpUrl("Tanıtım videosu"),
  credits: z
    .array(z.object({ userId: z.uuid(), role: z.string().trim().max(100) }))
    .max(20)
    .default([]),
});

/** Oyun bilgileri (ad, açıklama, tür, motor, teknolojiler, talimatlar, video, üyeler ve görevleri). */
export async function saveGameInfo(
  actor: Actor,
  eventId: string,
  input: unknown,
) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const data = parseInput(infoSchema, input);
  const event = await loadEvent(db, eventId);
  assertWritable(event);

  return db.$transaction(async (tx) => {
    await assertSubmissionOpen(tx, eventId);
    const members = await tx.teamMember.findMany({
      where: { teamId, isActive: true },
      select: { userId: true },
    });
    const memberIds = new Set(members.map((m) => m.userId));
    const credits = data.credits.filter(
      (c) => c.role && memberIds.has(c.userId),
    );
    const technologies = [
      ...new Set(
        data.technologies
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ].slice(0, 15);
    const values = {
      title: data.title,
      description: data.description,
      genre: data.genre,
      engine: data.engine,
      technologies,
      instructions: data.instructions,
      videoUrl: data.videoUrl,
    };
    const existing = await loadTeamGame(tx, eventId, teamId);
    const game = existing
      ? await tx.game.update({ where: { id: existing.id }, data: values })
      : await tx.game.create({
          data: {
            ...values,
            eventId,
            teamId,
            slug: await uniqueSlug(tx, data.title),
          },
        });
    await tx.gameCredit.deleteMany({ where: { gameId: game.id } });
    if (credits.length)
      await tx.gameCredit.createMany({
        data: credits.map((c) => ({
          gameId: game.id,
          userId: c.userId,
          role: c.role,
        })),
      });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: existing ? "game.updated" : "game.created",
      entityType: "Game",
      entityId: game.id,
      metadata: { title: data.title },
    });
    return game;
  });
}

/** Kapak ve ekran görüntüleri (PNG/JPEG/WEBP, içerik imzasıyla doğrulanır). */
export async function uploadGameImage(
  actor: Actor,
  eventId: string,
  kind: "cover" | "screenshot",
  file: File | null,
) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  if (!file || file.size === 0)
    throw errors.validation("Görsel seçin.", { image: ["Görsel seçin."] });
  const validated = await validateUpload(file, {
    maxBytes: event.config.uploads.imageMaxMb * 1024 * 1024,
    allowed: ["png", "jpeg", "webp"],
    field: "image",
  });

  let discard: (() => Promise<void>) | null = null;
  let oldKey: string | null = null;
  try {
    await db.$transaction(async (tx) => {
      await assertSubmissionOpen(tx, eventId);
      const game = await loadTeamGame(tx, eventId, teamId);
      if (!game) throw errors.conflict("Önce oyun bilgilerini kaydedin.");
      const stored = await storeFile(tx, validated, {
        ownerId: actor.userId,
        purpose: kind === "cover" ? "GAME_COVER" : "GAME_SCREENSHOT",
        visibility: "PRIVATE",
      });
      discard = stored.discard;
      if (kind === "cover") {
        if (game.coverFileId) {
          const old = await tx.storedFile.update({
            where: { id: game.coverFileId },
            data: { deletedAt: new Date() },
          });
          oldKey = old.storageKey;
        }
        await tx.game.update({
          where: { id: game.id },
          data: { coverFileId: stored.record.id },
        });
      } else {
        const count = await tx.gameScreenshot.count({
          where: { gameId: game.id },
        });
        if (count >= 6)
          throw errors.conflict("En fazla 6 ekran görüntüsü eklenebilir.");
        await tx.gameScreenshot.create({
          data: { gameId: game.id, fileId: stored.record.id, order: count },
        });
      }
    });
  } catch (error) {
    const d = discard as (() => Promise<void>) | null;
    if (d) await d().catch(() => undefined);
    throw error;
  }
  if (oldKey) await deleteObject(oldKey).catch(() => undefined);
}

export async function deleteScreenshot(
  actor: Actor,
  eventId: string,
  screenshotId: string,
) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const key = await db.$transaction(async (tx) => {
    await assertSubmissionOpen(tx, eventId);
    const shot = await tx.gameScreenshot.findFirst({
      where: { id: parseId(screenshotId), game: { teamId, eventId } },
      include: { file: true },
    });
    if (!shot) throw errors.notFound("Görsel bulunamadı.");
    await tx.gameScreenshot.delete({ where: { id: shot.id } });
    await tx.storedFile.update({
      where: { id: shot.fileId },
      data: { deletedAt: new Date() },
    });
    return shot.file.storageKey;
  });
  await deleteObject(key).catch(() => undefined);
}

/**
 * Yeni teslim sürümü. Oyun dosyası ZIP olarak yüklenir (HTML5 ise index.html içermeli) ve/veya indirme
 * bağlantısı verilir. Sürüm numarası oyun satırı kilitlenerek atanır (eşzamanlı teslimlerde çakışma olmaz).
 */
export async function createGameVersion(
  actor: Actor,
  eventId: string,
  input: unknown,
  build: File | null,
) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const data = parseInput(
    z.object({
      notes: z.string().trim().max(2000).default(""),
      sourceUrl: httpUrl("Kaynak kodu"),
      downloadUrl: httpUrl("İndirme"),
    }),
    input,
  );
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  // Ağır işlerden önce hızlı kontrol (asıl kontrol transaction içinde tekrarlanır).
  await assertSubmissionOpen(db, eventId);

  const hasBuild = !!build && build.size > 0;
  if (!hasBuild && !data.downloadUrl)
    throw errors.validation(
      "Oyun dosyası (ZIP) yükleyin veya indirme bağlantısı girin.",
    );
  const validated = hasBuild
    ? await validateUpload(build!, {
        maxBytes: event.config.uploads.gameBuildMaxMb * 1024 * 1024,
        allowed: ["zip"],
        field: "build",
      })
    : null;
  const extracted = validated
    ? extractHtml5Build(new Uint8Array(validated.buffer))
    : { isHtml5: false, files: [], rejected: [] };

  const cleanups: Array<() => Promise<void>> = [];
  try {
    const buildFiles = extracted.isHtml5
      ? await storeBuildFiles(extracted.files)
      : null;
    if (buildFiles) cleanups.push(buildFiles.discard);

    return await db.$transaction(
      async (tx) => {
        await assertSubmissionOpen(tx, eventId);
        const game = await loadTeamGame(tx, eventId, teamId);
        if (!game) throw errors.conflict("Önce oyun bilgilerini kaydedin.");
        await tx.$queryRaw`SELECT 1 FROM "Game" WHERE "id" = ${game.id}::uuid FOR UPDATE`;
        const last = await tx.gameVersion.findFirst({
          where: { gameId: game.id },
          orderBy: { number: "desc" },
          select: { number: true },
        });

        let buildFileId: string | null = null;
        if (validated) {
          const stored = await storeFile(tx, validated, {
            ownerId: actor.userId,
            purpose: "GAME_BUILD",
            visibility: "PRIVATE",
          });
          cleanups.push(stored.discard);
          buildFileId = stored.record.id;
        }
        const version = await tx.gameVersion.create({
          data: {
            gameId: game.id,
            number: (last?.number ?? 0) + 1,
            notes: data.notes,
            sourceUrl: data.sourceUrl,
            downloadUrl: data.downloadUrl,
            buildFileId,
            isHtml5: extracted.isHtml5,
            createdById: actor.userId,
          },
        });
        if (buildFiles?.stored.length) {
          await tx.gameBuildFile.createMany({
            data: buildFiles.stored.map((f) => ({
              ...f,
              versionId: version.id,
            })),
          });
        }
        await writeAudit(tx, {
          actorId: actor.userId,
          eventId,
          action: "game.versionSubmitted",
          entityType: "GameVersion",
          entityId: version.id,
          metadata: {
            number: version.number,
            isHtml5: extracted.isHtml5,
            files: buildFiles?.stored.length ?? 0,
            rejected: extracted.rejected.length,
          },
        });
        return { version, rejected: extracted.rejected };
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    for (const c of cleanups) await c().catch(() => undefined);
    throw error;
  }
}

/** Jüriye sunulacak sürümü kesinleştirir (yalnızca son tarihten önce). */
export async function finalizeVersion(
  actor: Actor,
  eventId: string,
  versionId: string,
) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  await db.$transaction(async (tx) => {
    await assertSubmissionOpen(tx, eventId);
    const version = await tx.gameVersion.findFirst({
      where: {
        id: parseId(versionId, "Sürüm bulunamadı."),
        game: { teamId, eventId },
      },
    });
    if (!version) throw errors.notFound("Sürüm bulunamadı.");
    await tx.game.update({
      where: { id: version.gameId },
      data: { finalVersionId: version.id, finalizedAt: new Date() },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "game.finalized",
      entityType: "Game",
      entityId: version.gameId,
      metadata: { version: version.number },
    });
  });
}

/** Değerlendirilecek sürüm: kesinleştirilmiş sürüm, yoksa son tarihten önceki en son sürüm. */
export async function judgedVersionId(
  client: Db,
  gameId: string,
): Promise<string | null> {
  const game = await client.game.findUnique({
    where: { id: gameId },
    select: {
      finalVersionId: true,
      event: { select: { jam: { select: { endsAt: true } } } },
    },
  });
  if (!game) return null;
  if (game.finalVersionId) return game.finalVersionId;
  const endsAt = game.event.jam?.endsAt;
  const latest = await client.gameVersion.findFirst({
    where: { gameId, ...(endsAt ? { createdAt: { lte: endsAt } } : {}) },
    orderBy: { number: "desc" },
    select: { id: true },
  });
  return latest?.id ?? null;
}

const gameDetailSelect = {
  id: true,
  eventId: true,
  teamId: true,
  slug: true,
  title: true,
  description: true,
  genre: true,
  engine: true,
  technologies: true,
  instructions: true,
  videoUrl: true,
  coverFileId: true,
  finalVersionId: true,
  finalizedAt: true,
  publishedAt: true,
  team: { select: { name: true, logoFileId: true } },
  screenshots: {
    orderBy: { order: "asc" as const },
    select: { id: true, fileId: true },
  },
  credits: {
    select: { role: true, user: { select: { id: true, fullName: true } } },
  },
  versions: {
    orderBy: { number: "desc" as const },
    select: {
      id: true,
      number: true,
      notes: true,
      isHtml5: true,
      sourceUrl: true,
      downloadUrl: true,
      buildFileId: true,
      createdAt: true,
      createdBy: { select: { fullName: true } },
      _count: { select: { files: true } },
    },
  },
};

/** Takımın kendi oyunu (teslim ekranı). */
export async function getMyGame(actor: Actor, eventId: string) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const [game, jam, members] = await Promise.all([
    db.game.findUnique({ where: { teamId }, select: gameDetailSelect }),
    db.gameJam.findUnique({
      where: { eventId },
      select: { startsAt: true, endsAt: true },
    }),
    db.teamMember.findMany({
      where: { teamId, isActive: true },
      select: {
        userId: true,
        roleTitle: true,
        user: { select: { fullName: true } },
      },
    }),
  ]);
  const now = new Date();
  return {
    game,
    jam,
    members,
    open: !!jam && canSubmitAt(jam, now),
    judgedVersionId: game ? await judgedVersionId(db, game.id) : null,
  };
}

/** Bir oyunu görebilecekler: organizatör, jüri, destek veren eğitmen ve oyunun takımı. Yayınlanmışsa herkes (public sayfa ayrı). */
async function canViewUnpublishedGame(
  actor: Actor,
  eventId: string,
  teamId: string,
) {
  if (
    ["jam.manage", "jury.evaluate", "support.respond"].some((p) =>
      hasEventPermission(actor, eventId, p as "jam.manage"),
    )
  )
    return true;
  const membership = await findMyMembership(db, actor, eventId);
  return membership?.teamId === teamId;
}

export async function getGameForStaff(
  actor: Actor,
  eventId: string,
  gameId: string,
) {
  const game = await db.game.findFirst({
    where: { id: parseId(gameId, "Oyun bulunamadı."), eventId },
    select: gameDetailSelect,
  });
  if (!game || !(await canViewUnpublishedGame(actor, eventId, game.teamId)))
    throw errors.notFound("Oyun bulunamadı.");
  return { game, judgedVersionId: await judgedVersionId(db, game.id) };
}

/** Organizatör onayıyla yayın: yarışma bitmiş ve en az bir sürüm olmalı. */
export async function setGamePublished(
  actor: Actor,
  eventId: string,
  gameId: string,
  publish: boolean,
) {
  assertEventPermission(actor, eventId, "game.publish");
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  await db.$transaction(async (tx) => {
    const game = await tx.game.findFirst({
      where: { id: parseId(gameId, "Oyun bulunamadı."), eventId },
      select: { id: true, publishedAt: true },
    });
    if (!game) throw errors.notFound("Oyun bulunamadı.");
    if (publish) {
      const jam = await tx.gameJam.findUnique({
        where: { eventId },
        select: { endsAt: true },
      });
      if (!jam || new Date() <= jam.endsAt)
        throw errors.conflict(
          "Oyunlar teslim süresi bittikten sonra yayınlanabilir.",
        );
      if (!(await judgedVersionId(tx, game.id)))
        throw errors.conflict(
          "Teslim edilmiş sürümü olmayan oyun yayınlanamaz.",
        );
    }
    await tx.game.update({
      where: { id: game.id },
      data: publish
        ? { publishedAt: new Date(), publishedById: actor.userId }
        : { publishedAt: null, publishedById: null },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: publish ? "game.published" : "game.unpublished",
      entityType: "Game",
      entityId: game.id,
    });
  });
}

// ───────────────────────────── Herkese açık oyun sayfaları ─────────────────────────────

export async function getPublicGame(slug: string) {
  const game = await db.game.findFirst({
    where: {
      slug,
      publishedAt: { not: null },
      event: { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    },
    select: {
      ...gameDetailSelect,
      event: { select: { id: true, name: true, slug: true } },
      awards: {
        where: {
          category: { event: { jam: { resultsPublishedAt: { not: null } } } },
        },
        select: { rank: true, category: { select: { name: true } } },
      },
    },
  });
  if (!game) return null;
  const versionId = await judgedVersionId(db, game.id);
  const version = game.versions.find((v) => v.id === versionId) ?? null;
  return {
    ...game,
    // Yayın sayfasında yalnızca değerlendirilen sürüm gösterilir; ara sürümler ve oluşturan kişiler gizlenir.
    versions: undefined,
    version: version ? { ...version, createdBy: undefined } : null,
    playToken: version?.isHtml5 ? createPlayToken(version.id) : null,
  };
}

export async function listPublicGames(eventId: string) {
  return db.game.findMany({
    where: { eventId, publishedAt: { not: null } },
    orderBy: { title: "asc" },
    select: {
      id: true,
      slug: true,
      title: true,
      genre: true,
      engine: true,
      coverFileId: true,
      team: { select: { name: true } },
    },
  });
}

/** Ekip/jüri/organizatör için oynatma bağlantısı (yayınlanmamış oyun da olabilir). */
export async function getPlayTokenForStaff(
  actor: Actor,
  eventId: string,
  versionId: string,
) {
  const version = await db.gameVersion.findFirst({
    where: {
      id: parseId(versionId, "Sürüm bulunamadı."),
      isHtml5: true,
      game: { eventId },
    },
    select: { id: true, game: { select: { teamId: true } } },
  });
  if (
    !version ||
    !(await canViewUnpublishedGame(actor, eventId, version.game.teamId))
  )
    throw errors.notFound("Sürüm bulunamadı.");
  return createPlayToken(version.id);
}
