import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { enforceRateLimit } from "@/server/rate-limit";
import { generateToken, hashToken } from "@/server/auth/tokens";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";
import { Prisma } from "@/generated/prisma/client";
import { emailField } from "@/lib/validation";
import { parseEventSettings } from "../events/event-settings";
import { parseId } from "./jam.access";

/**
 * Halkın favorisi oylaması (madde 13, kabul testi 24).
 *  Kötüye kullanım önlemleri:
 *   - Oy, e-postaya gönderilen tek kullanımlık bağlantıyla onaylanınca sayılır (sahte/rastgele oy üretilemez).
 *   - Bir e-posta bir etkinlikte yalnızca BİR onaylı oy verebilir: kısmi benzersiz indeks (eventId, emailHash)
 *     WHERE confirmedAt IS NOT NULL → eşzamanlı onaylarda bile ikinci oy veritabanında reddedilir.
 *   - Ham e-posta oy tablosunda saklanmaz (SHA-256 özeti), IP de özetlenir.
 *   - IP ve e-posta başına hız sınırı; izin verilen alan adları ayarlanabilir; takım üyeleri kendi oyunlarına oy veremez.
 *   - Oylama yalnızca tanımlı zaman aralığında ve yalnızca yayınlanmış oyunlara açıktır.
 */

const VOTE_TTL_MINUTES = 30;

async function loadVotableGame(gameId: string) {
  const game = await db.game.findFirst({
    where: { id: parseId(gameId, "Oyun bulunamadı."), publishedAt: { not: null }, event: { status: "PUBLISHED" } },
    select: {
      id: true,
      title: true,
      teamId: true,
      eventId: true,
      event: { select: { name: true, settings: true, jam: { select: { votingStartsAt: true, votingEndsAt: true } } } },
    },
  });
  if (!game) throw errors.notFound("Oyun bulunamadı.");
  return game;
}

function assertVotingOpen(jam: { votingStartsAt: Date | null; votingEndsAt: Date | null } | null, now = new Date()) {
  if (!jam?.votingStartsAt || !jam.votingEndsAt || now < jam.votingStartsAt || now > jam.votingEndsAt) {
    throw errors.conflict("Halkın favorisi oylaması şu an açık değil.");
  }
}

/** Oy isteği: e-postaya onay bağlantısı gönderilir. Yanıt, e-postanın daha önce oy verip vermediğini açığa çıkarmaz. */
export async function requestVote(input: unknown, ipAddress: string) {
  const { gameId, email } = parseInput(z.object({ gameId: z.string(), email: emailField() }), input);
  await enforceRateLimit(`vote:ip:${ipAddress}`, { limit: 20, windowMs: 60 * 60 * 1000 });
  await enforceRateLimit(`vote:email:${email}`, { limit: 5, windowMs: 60 * 60 * 1000 });

  const game = await loadVotableGame(gameId);
  assertVotingOpen(game.event.jam);
  const domains = parseEventSettings(game.event.settings).voting.allowedEmailDomains;
  const domain = email.split("@")[1]!;
  if (domains.length && !domains.includes(domain)) {
    throw errors.validation(`Oy vermek için şu alan adlarından bir e-posta kullanın: ${domains.join(", ")}.`, { email: ["Bu alan adı kabul edilmiyor."] });
  }
  // Takım üyeleri kendi oyunlarına oy veremez.
  const teamMember = await db.teamMember.findFirst({ where: { teamId: game.teamId, isActive: true, user: { email } } });
  if (teamMember) throw errors.forbidden("Kendi takımınızın oyununa oy veremezsiniz.");

  const emailHash = hashToken(`${game.eventId}:${email}`);
  const already = await db.publicVote.findFirst({ where: { eventId: game.eventId, emailHash, confirmedAt: { not: null } }, select: { id: true } });
  if (already) return { sent: true }; // Kayıt varlığı sızdırılmaz; ikinci oy zaten onaylanamaz.

  const raw = generateToken();
  await db.$transaction(async (tx) => {
    await tx.publicVote.create({
      data: {
        eventId: game.eventId,
        gameId: game.id,
        emailHash,
        tokenHash: hashToken(raw),
        ipHash: hashToken(`ip:${ipAddress}`),
        expiresAt: new Date(Date.now() + VOTE_TTL_MINUTES * 60_000),
      },
    });
    await enqueueEmail(tx, {
      to: email,
      eventId: game.eventId,
      entityType: "PublicVote",
      content: emailTemplates.voteConfirm({
        eventName: game.event.name,
        gameTitle: game.title,
        link: `${getEnv().APP_URL}/oy/onayla?token=${encodeURIComponent(raw)}`,
        minutes: VOTE_TTL_MINUTES,
      }),
    });
  });
  return { sent: true };
}

/**
 * Oy onayı. Token tek kullanımlıktır (koşullu güncelleme). Aynı e-postanın ikinci onayı kısmi benzersiz indeks
 * tarafından reddedilir — iki onay aynı anda gelse bile yalnızca biri sayılır.
 */
export async function confirmVote(rawToken: string) {
  if (!rawToken || rawToken.length > 200) throw errors.validation("Bağlantı geçersiz.");
  const vote = await db.publicVote.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    select: { id: true, eventId: true, expiresAt: true, game: { select: { title: true, slug: true, event: { select: { jam: { select: { votingStartsAt: true, votingEndsAt: true } } } } } } },
  });
  if (!vote) throw errors.validation("Bağlantı geçersiz veya daha önce kullanılmış.");
  if (vote.expiresAt < new Date()) throw errors.validation("Bağlantının süresi doldu. Yeniden oy verin.");
  assertVotingOpen(vote.game.event.jam);
  try {
    const { count } = await db.publicVote.updateMany({
      where: { id: vote.id, confirmedAt: null, tokenHash: { not: null } },
      data: { confirmedAt: new Date(), tokenHash: null },
    });
    if (count !== 1) throw errors.validation("Bağlantı geçersiz veya daha önce kullanılmış.");
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      await db.publicVote.updateMany({ where: { id: vote.id }, data: { tokenHash: null } });
      throw errors.conflict("Bu e-posta adresiyle bu etkinlikte zaten oy verildi.");
    }
    throw error;
  }
  return { gameTitle: vote.game.title, gameSlug: vote.game.slug };
}

/** Oy sayıları (organizatör). Herkese açık sayılar yalnızca oylama bittikten sonra gösterilir. */
export async function getVoteCounts(actor: Actor | null, eventId: string) {
  if (actor) assertEventPermission(actor, eventId, "jury.manage");
  else {
    const jam = await db.gameJam.findUnique({ where: { eventId }, select: { votingEndsAt: true } });
    if (!jam?.votingEndsAt || new Date() <= jam.votingEndsAt) return null;
  }
  const rows = await db.publicVote.groupBy({ by: ["gameId"], where: { eventId, confirmedAt: { not: null } }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.gameId, r._count._all]));
}

/** Süresi geçmiş, onaylanmamış oy istekleri temizlenir (arka plan işi). */
export async function purgeExpiredVotes(now = new Date()) {
  const { count } = await db.publicVote.deleteMany({ where: { confirmedAt: null, expiresAt: { lt: new Date(now.getTime() - 24 * 3600 * 1000) } } });
  return count;
}
