import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { enforceRateLimit } from "@/server/rate-limit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { generateToken, hashToken } from "@/server/auth/tokens";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import type { AttendanceStatus } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { parseEventSettings } from "../events/event-settings";
import { assertWritable, canTeach, loadSession } from "./training.access";
import { checkInStatus, isCheckInWindowOpen, summarizeAttendance } from "./training.rules";

/**
 * Yoklama ve devam zorunluluğu (madde 08).
 *  - Süreli QR: kod kısa ömürlüdür (varsayılan 60 sn) ve yalnızca özeti saklanır; süresi dolan kod reddedilir (kabul testi 08).
 *  - Mükerrer yoklama (sessionId, userId) benzersiz kısıtıyla veritabanında engellenir (kabul testi 09).
 *  - Her manuel değişiklik AttendanceChange tablosuna gerekçesiyle yazılır.
 */

const STATUSES = ["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const;

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

// ───────────────────────────── QR ─────────────────────────────

/** Görevli/organizatör ekranda göstermek için yeni bir QR kodu üretir. */
export async function issueQrCode(actor: Actor, eventId: string, sessionId: string) {
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.forbidden("Yalnızca bu eğitimin görevlileri yoklama alabilir.");
  assertWritable(session.event);
  if (session.status === "CANCELLED") throw errors.conflict("İptal edilmiş eğitimde yoklama alınamaz.");
  const settings = parseEventSettings(session.event.settings).attendance;
  if (!isCheckInWindowOpen(session, new Date(), settings.qrGraceMinutes)) {
    throw errors.conflict("QR yoklama yalnızca eğitimden 15 dk önce ile bitişinden kısa süre sonrası arasında açılabilir.");
  }

  const raw = generateToken();
  const expiresAt = new Date(Date.now() + settings.qrTtlSeconds * 1000);
  await db.attendanceQrCode.create({ data: { sessionId, tokenHash: hashToken(raw), expiresAt, createdById: actor.userId } });
  return { url: `${getEnv().APP_URL}/yoklama?k=${encodeURIComponent(raw)}`, expiresAt, ttlSeconds: settings.qrTtlSeconds };
}

/**
 * Katılımcı QR'ı okuttuğunda: kod geçerli ve süresi dolmamış olmalı, kişi etkinliğin aktif katılımcısı olmalı.
 * Aynı oturum için ikinci yoklama reddedilir.
 */
export async function checkInWithQr(actor: Actor, rawCode: string, ipAddress: string) {
  await enforceRateLimit(`qr:user:${actor.userId}`, { limit: 20, windowMs: 10 * 60 * 1000 });
  await enforceRateLimit(`qr:ip:${ipAddress}`, { limit: 200, windowMs: 10 * 60 * 1000 });
  if (!rawCode || rawCode.length > 100) throw errors.validation("QR kodu geçersiz.");

  const code = await db.attendanceQrCode.findUnique({
    where: { tokenHash: hashToken(rawCode) },
    include: { session: { include: { event: { select: { id: true, status: true, settings: true } } } } },
  });
  if (!code) throw errors.validation("QR kodu geçersiz.");
  const now = new Date();
  if (code.expiresAt <= now) throw errors.validation("QR kodunun süresi doldu. Ekrandaki güncel kodu okutun.");

  const { session } = code;
  const eventId = session.eventId;
  // Yoklama yalnızca gerçek (aktif) katılımcı üyeliği olan kişiye yazılır; sistem yöneticisi bile katılımcı yerine geçemez.
  const isParticipant = await db.eventMember.findFirst({ where: { eventId, userId: actor.userId, role: "PARTICIPANT", isActive: true }, select: { id: true } });
  if (!isParticipant || !hasEventPermission(actor, eventId, "training.attend")) throw errors.forbidden("Bu eğitimin katılımcısı değilsiniz.");
  if (session.status === "CANCELLED") throw errors.conflict("Eğitim iptal edilmiş.");
  assertWritable(session.event);

  const settings = parseEventSettings(session.event.settings).attendance;
  const status = checkInStatus(session.startsAt, now, settings.lateAfterMinutes);
  try {
    await db.$transaction(async (tx) => {
      const record = await tx.attendanceRecord.create({
        data: { sessionId: session.id, userId: actor.userId, status, method: "QR", checkedInAt: now },
      });
      await tx.attendanceChange.create({ data: { recordId: record.id, actorId: actor.userId, toStatus: status, reason: "QR yoklama" } });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw errors.conflict("Bu eğitim için yoklamanız zaten alınmış.");
    throw error;
  }
  return { sessionTitle: session.title, status };
}

// ───────────────────────────── Manuel yoklama ─────────────────────────────

const markSchema = z.object({
  userId: z.uuid(),
  status: z.enum(STATUSES),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Manuel yoklama/düzeltme. İlk kayıt görevli tarafından gerekçesiz alınabilir; var olan kaydın
 * DEĞİŞTİRİLMESİ gerekçe ister ve geçmişe yazılır. Değişiklik yalnızca organizatör veya görevli yapabilir.
 */
export async function markAttendance(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  const { userId, status, reason } = parseInput(markSchema, input);
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.forbidden("Yalnızca bu eğitimin görevlileri yoklama alabilir.");
  assertWritable(session.event);
  if (session.status === "CANCELLED") throw errors.conflict("İptal edilmiş eğitimde yoklama alınamaz.");

  const participant = await db.eventMember.findFirst({ where: { eventId, userId, role: "PARTICIPANT", isActive: true } });
  if (!participant) throw errors.notFound("Katılımcı bulunamadı.");

  await db.$transaction(async (tx) => {
    // Eşzamanlı iki görevli aynı kişiyi işaretlerse satır kilidiyle sıraya girer.
    const existing = await tx.$queryRaw<{ id: string; status: AttendanceStatus }[]>`
      SELECT "id", "status" FROM "AttendanceRecord" WHERE "sessionId" = ${sessionId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`;
    const current = existing[0];
    if (current) {
      if (current.status === status) return;
      if (!reason || reason.length < 5) {
        throw errors.validation("Yoklama değişikliği için gerekçe girin (en az 5 karakter).", { reason: ["Gerekçe gerekli."] });
      }
      await tx.attendanceRecord.update({ where: { id: current.id }, data: { status, method: "MANUAL", recordedById: actor.userId } });
      await tx.attendanceChange.create({ data: { recordId: current.id, actorId: actor.userId, fromStatus: current.status, toStatus: status, reason } });
      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "attendance.changed",
        entityType: "AttendanceRecord",
        entityId: current.id,
        metadata: { from: current.status, to: status, reason },
      });
    } else {
      const record = await tx.attendanceRecord.create({
        data: { sessionId, userId, status, method: "MANUAL", recordedById: actor.userId, checkedInAt: status === "PRESENT" || status === "LATE" ? new Date() : null },
      });
      await tx.attendanceChange.create({ data: { recordId: record.id, actorId: actor.userId, toStatus: status, reason: reason || null } });
    }
  });
}

/** Oturumun yoklama listesi: etkinliğin tüm aktif katılımcıları + varsa kayıtları ve değişiklik geçmişi. */
export async function getSessionAttendance(actor: Actor, eventId: string, sessionId: string) {
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.notFound("Eğitim bulunamadı.");
  const [participants, records] = await Promise.all([
    db.eventMember.findMany({
      where: { eventId, role: "PARTICIPANT", isActive: true },
      select: { category: true, user: { select: { id: true, fullName: true } } },
      orderBy: { user: { fullName: "asc" } },
    }),
    db.attendanceRecord.findMany({
      where: { sessionId },
      include: {
        changes: {
          orderBy: { createdAt: "desc" },
          select: { fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
        },
      },
    }),
  ]);
  const byUser = new Map(records.map((r) => [r.userId, r]));
  return {
    session: { id: session.id, title: session.title, startsAt: session.startsAt, endsAt: session.endsAt, status: session.status },
    rows: participants.map((p) => {
      const r = byUser.get(p.user.id);
      return {
        userId: p.user.id,
        fullName: p.user.fullName,
        category: p.category,
        status: r?.status ?? null,
        method: r?.method ?? null,
        checkedInAt: r?.checkedInAt ?? null,
        history: r?.changes ?? [],
      };
    }),
  };
}

// ───────────────────────────── Devam oranı ─────────────────────────────

async function heldSessionIds(eventId: string, now = new Date()) {
  const sessions = await db.trainingSession.findMany({
    where: { eventId, status: "SCHEDULED", startsAt: { lte: now } },
    select: { id: true },
  });
  return sessions.map((s) => s.id);
}

/** Katılımcının kendi devam durumu (öğrenci kendi durumunu görebilir). */
export async function getMyAttendance(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "training.attend");
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  const settings = parseEventSettings(event.settings).attendance;
  const [held, sessions, records] = await Promise.all([
    heldSessionIds(eventId),
    db.trainingSession.findMany({ where: { eventId }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, status: true } }),
    db.attendanceRecord.findMany({ where: { userId: actor.userId, session: { eventId } }, select: { sessionId: true, status: true } }),
  ]);
  const summary = summarizeAttendance(held, records, settings);
  const bySession = new Map(records.map((r) => [r.sessionId, r.status]));
  return {
    summary,
    minRatePercent: settings.minRatePercent,
    sessions: sessions.map((s) => ({
      ...s,
      held: held.includes(s.id),
      myStatus: bySession.get(s.id) ?? (held.includes(s.id) ? ("ABSENT" as const) : null),
    })),
  };
}

/** Organizatör raporu: her katılımcının devam oranı ve koşulu karşılayıp karşılamadığı. */
export async function getAttendanceReport(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "attendance.manage");
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  const settings = parseEventSettings(event.settings).attendance;
  const [held, participants, records] = await Promise.all([
    heldSessionIds(eventId),
    db.eventMember.findMany({
      where: { eventId, role: "PARTICIPANT", isActive: true },
      select: { category: true, attendanceWarnedAt: true, user: { select: { id: true, fullName: true, email: true } } },
      orderBy: { user: { fullName: "asc" } },
    }),
    db.attendanceRecord.findMany({ where: { session: { eventId } }, select: { userId: true, sessionId: true, status: true } }),
  ]);
  const rows = participants.map((p) => ({
    userId: p.user.id,
    fullName: p.user.fullName,
    email: p.user.email,
    category: p.category,
    warnedAt: p.attendanceWarnedAt,
    ...summarizeAttendance(
      held,
      records.filter((r) => r.userId === p.user.id),
      settings,
    ),
  }));
  return { heldSessions: held.length, minRatePercent: settings.minRatePercent, rows, failing: rows.filter((r) => !r.meetsRequirement).length };
}

/**
 * Devam koşulunu karşılamayanlara uyarı e-postası. Aynı kişiye 24 saatte en fazla bir uyarı gider
 * (koşullu güncelleme ile; iki organizatör aynı anda bassa bile tekrar gönderilmez).
 */
export async function sendAttendanceWarnings(actor: Actor, eventId: string) {
  const report = await getAttendanceReport(actor, eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true } });
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  let sent = 0;
  for (const row of report.rows.filter((r) => !r.meetsRequirement && r.ratePercent !== null)) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.eventMember.updateMany({
        where: {
          eventId,
          userId: row.userId,
          role: "PARTICIPANT",
          OR: [{ attendanceWarnedAt: null }, { attendanceWarnedAt: { lt: dayAgo } }],
        },
        data: { attendanceWarnedAt: new Date() },
      });
      if (count !== 1) return;
      await enqueueEmail(tx, {
        to: row.email,
        eventId,
        entityType: "EventMember",
        entityId: row.userId,
        content: emailTemplates.attendanceWarning({
          eventName: event.name,
          fullName: row.fullName,
          ratePercent: row.ratePercent!,
          minRatePercent: report.minRatePercent,
          link: `${getEnv().APP_URL}/panel/egitim/${eventId}/devam`,
        }),
      });
      sent++;
    });
  }
  await writeAudit(db, { actorId: actor.userId, eventId, action: "attendance.warningsSent", entityType: "Event", entityId: eventId, metadata: { sent } });
  return { sent };
}
