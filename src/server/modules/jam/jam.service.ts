import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { assertWritable, loadEvent } from "./jam.access";
import { isThemeRevealed, jamState } from "./jam.rules";

/**
 * Game Jam süreci (madde 11).
 *
 * Tema gizliliği (kabul testi 11): tema ayrı tabloda tutulur ve yalnızca bu dosyadaki fonksiyonlar okur.
 * Organizatör dışındaki herkes için sorgu `themeRevealAt <= şimdi` koşuluyla VERİTABANINDA filtrelenir;
 * açıklanma anından önce tema metni sunucu belleğine bile yüklenmez, dolayısıyla hiçbir yanıta sızamaz.
 */

const jamSelect = {
  id: true,
  rules: true,
  themeRevealAt: true,
  startsAt: true,
  endsAt: true,
  themeAnnouncedAt: true,
  votingStartsAt: true,
  votingEndsAt: true,
  resultsPublishAt: true,
  resultsPublishedAt: true,
  extensions: { orderBy: { createdAt: "desc" as const }, select: { fromEndsAt: true, toEndsAt: true, reason: true, createdAt: true } },
};

async function readTheme(jamId: string, includeUnrevealed: boolean) {
  const now = new Date();
  return db.jamTheme.findFirst({
    where: { jamId, ...(includeUnrevealed ? {} : { jam: { themeRevealAt: { lte: now } } }) },
    select: { title: true, description: true },
  });
}

/** Etkinlik üyeleri için Game Jam görünümü. Tema yalnızca açıklandıysa (veya organizatöre) döner. */
export async function getJamView(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "event.viewInternal");
  const jam = await db.gameJam.findUnique({ where: { eventId }, select: jamSelect });
  if (!jam) return null;
  const now = new Date();
  const isManager = hasEventPermission(actor, eventId, "jam.manage");
  const theme = await readTheme(jam.id, isManager);
  return { ...jam, state: jamState(jam, now), themeRevealed: isThemeRevealed(jam, now), theme, now };
}

/** Herkese açık: yalnızca açıklanmış tema ve tarih bilgisi. */
export async function getPublicJam(eventId: string) {
  const jam = await db.gameJam.findUnique({
    where: { eventId },
    select: { id: true, startsAt: true, endsAt: true, themeRevealAt: true, votingStartsAt: true, votingEndsAt: true, resultsPublishedAt: true },
  });
  if (!jam) return null;
  return { ...jam, theme: await readTheme(jam.id, false) };
}

const optionalDate = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.date().optional());

const jamSchema = z
  .object({
    rules: z.string().trim().max(10_000).default(""),
    themeTitle: z.string().trim().min(2, "Tema başlığı gerekli.").max(150),
    themeDescription: z.string().trim().max(4000).default(""),
    themeRevealAt: z.coerce.date({ error: "Tema açıklanma zamanı gerekli." }),
    startsAt: z.coerce.date({ error: "Başlangıç gerekli." }),
    endsAt: z.coerce.date({ error: "Teslim son tarihi gerekli." }),
    votingStartsAt: optionalDate,
    votingEndsAt: optionalDate,
    resultsPublishAt: optionalDate,
  })
  .refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"], message: "Son tarih başlangıçtan sonra olmalı." })
  .refine((v) => v.themeRevealAt <= v.startsAt, { path: ["themeRevealAt"], message: "Tema en geç yarışma başlarken açıklanmalı." })
  .refine((v) => !v.votingStartsAt || !v.votingEndsAt || v.votingEndsAt > v.votingStartsAt, { path: ["votingEndsAt"], message: "Oylama bitişi başlangıçtan sonra olmalı." })
  .refine((v) => !!v.votingStartsAt === !!v.votingEndsAt, { path: ["votingEndsAt"], message: "Oylama için başlangıç ve bitişi birlikte girin." });

/**
 * Game Jam takvimi ve teması. Yarışma başladıktan sonra son tarih buradan değiştirilemez;
 * yalnızca gerekçeli süre uzatma ile ileri alınabilir (geçmişi tutulur).
 */
export async function saveJam(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "jam.manage");
  const data = parseInput(jamSchema, input);
  const event = await loadEvent(db, eventId);
  assertWritable(event);

  return db.$transaction(async (tx) => {
    const existing = await tx.gameJam.findUnique({ where: { eventId } });
    const now = new Date();
    if (existing && now >= existing.startsAt) {
      if (+data.endsAt !== +existing.endsAt) throw errors.conflict("Yarışma başladı; son tarihi değiştirmek için süre uzatma kullanın.");
      if (+data.startsAt !== +existing.startsAt) throw errors.conflict("Başlamış yarışmanın başlangıcı değiştirilemez.");
    }
    if (existing && now >= existing.themeRevealAt && +data.themeRevealAt !== +existing.themeRevealAt) {
      throw errors.conflict("Tema açıklandı; açıklanma zamanı değiştirilemez.");
    }
    if (existing?.resultsPublishedAt) throw errors.conflict("Sonuçlar açıklandı; takvim değiştirilemez.");

    const values = {
      rules: data.rules,
      themeRevealAt: data.themeRevealAt,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      votingStartsAt: data.votingStartsAt ?? null,
      votingEndsAt: data.votingEndsAt ?? null,
      resultsPublishAt: data.resultsPublishAt ?? null,
    };
    const jam = existing
      ? await tx.gameJam.update({ where: { id: existing.id }, data: values })
      : await tx.gameJam.create({ data: { ...values, eventId } });
    await tx.jamTheme.upsert({
      where: { jamId: jam.id },
      create: { jamId: jam.id, title: data.themeTitle, description: data.themeDescription },
      update: { title: data.themeTitle, description: data.themeDescription },
    });
    // Tema metni denetim kaydına YAZILMAZ (denetim kaydını okuyabilenler temayı erken görmesin).
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: existing ? "jam.updated" : "jam.created",
      entityType: "GameJam",
      entityId: jam.id,
      metadata: { themeRevealAt: data.themeRevealAt, startsAt: data.startsAt, endsAt: data.endsAt, resultsPublishAt: data.resultsPublishAt ?? null },
    });
    return jam;
  });
}

/** Süre uzatma: yalnızca ileri, gerekçeli; katılımcılara bildirilir. */
export async function extendDeadline(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "jam.manage");
  const { endsAt, reason } = parseInput(
    z.object({ endsAt: z.coerce.date({ error: "Yeni son tarih gerekli." }), reason: z.string().trim().min(5, "Gerekçe en az 5 karakter.").max(500) }),
    input,
  );
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  return db.$transaction(async (tx) => {
    const jam = (await tx.$queryRaw<{ id: string; endsAt: Date; resultsPublishedAt: Date | null }[]>`
      SELECT "id", "endsAt", "resultsPublishedAt" FROM "GameJam" WHERE "eventId" = ${eventId}::uuid FOR UPDATE`)[0];
    if (!jam) throw errors.notFound("Game Jam tanımlı değil.");
    if (jam.resultsPublishedAt) throw errors.conflict("Sonuçlar açıklandı.");
    if (endsAt <= jam.endsAt) throw errors.validation("Yeni son tarih mevcut son tarihten sonra olmalı.");
    await tx.gameJam.update({ where: { id: jam.id }, data: { endsAt } });
    await tx.deadlineExtension.create({ data: { jamId: jam.id, actorId: actor.userId, fromEndsAt: jam.endsAt, toEndsAt: endsAt, reason } });
    const participants = await tx.eventMember.findMany({
      where: { eventId, role: "PARTICIPANT", isActive: true, user: { isActive: true } },
      select: { user: { select: { email: true } } },
    });
    const content = emailTemplates.deadlineExtended({ eventName: event.name, endsAt, reason, link: `${getEnv().APP_URL}/panel/jam/${eventId}` });
    for (const p of participants) await enqueueEmail(tx, { to: p.user.email, eventId, entityType: "GameJam", entityId: jam.id, content });
    await writeAudit(tx, { actorId: actor.userId, eventId, action: "jam.deadlineExtended", entityType: "GameJam", entityId: jam.id, metadata: { from: jam.endsAt, to: endsAt, reason } });
  });
}

/**
 * Arka plan işi: açıklanma zamanı gelen temaları katılımcılara duyurur. Koşullu güncelleme sayesinde
 * birden fazla süreç çalışsa bile duyuru bir kez yapılır.
 */
export async function announceThemes(now = new Date()) {
  const due = await db.gameJam.findMany({ where: { themeAnnouncedAt: null, themeRevealAt: { lte: now } }, select: { id: true, eventId: true } });
  let announced = 0;
  for (const jam of due) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.gameJam.updateMany({ where: { id: jam.id, themeAnnouncedAt: null }, data: { themeAnnouncedAt: now } });
      if (count !== 1) return;
      const [event, theme, participants] = await Promise.all([
        tx.event.findUniqueOrThrow({ where: { id: jam.eventId }, select: { name: true, status: true } }),
        tx.jamTheme.findUnique({ where: { jamId: jam.id }, select: { title: true } }),
        tx.eventMember.findMany({ where: { eventId: jam.eventId, role: "PARTICIPANT", isActive: true, user: { isActive: true } }, select: { user: { select: { email: true } } } }),
      ]);
      if (!theme || event.status === "ARCHIVED") return;
      const content = emailTemplates.themeRevealed({ eventName: event.name, theme: theme.title, link: `${getEnv().APP_URL}/panel/jam/${jam.eventId}` });
      for (const p of participants) await enqueueEmail(tx, { to: p.user.email, eventId: jam.eventId, entityType: "GameJam", entityId: jam.id, content });
      announced++;
    });
  }
  return announced;
}

/** Organizatör izleme ekranı: takım bazında geliştirme ve teslim durumu. */
export async function getJamMonitor(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "jam.manage");
  const teams = await db.team.findMany({
    where: { eventId, isActive: true },
    orderBy: { number: "asc" },
    select: {
      id: true,
      name: true,
      repoUrl: true,
      _count: { select: { members: { where: { isActive: true } }, devlogs: true } },
      tasks: { select: { status: true } },
      devlogs: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      supportRequests: { where: { status: { not: "RESOLVED" } }, select: { id: true } },
      game: {
        select: {
          id: true,
          title: true,
          slug: true,
          finalVersionId: true,
          finalizedAt: true,
          publishedAt: true,
          versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, createdAt: true, isHtml5: true } },
        },
      },
    },
  });
  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    repoUrl: t.repoUrl,
    members: t._count.members,
    tasksDone: t.tasks.filter((x) => x.status === "DONE").length,
    tasksTotal: t.tasks.length,
    devlogs: t._count.devlogs,
    lastDevlogAt: t.devlogs[0]?.createdAt ?? null,
    openSupport: t.supportRequests.length,
    game: t.game ? { ...t.game, latest: t.game.versions[0] ?? null } : null,
  }));
}
