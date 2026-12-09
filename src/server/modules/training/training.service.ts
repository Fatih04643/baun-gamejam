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
import type { Db } from "@/server/db";
import { assertWritable, loadSession } from "./training.access";
import { minutesBetween } from "./training.rules";

/**
 * Eğitim kampı planlaması (madde 06): oturumlar, görevli eğitmenler, takvim ve program değişikliği bildirimi.
 */

const dateTime = z.coerce.date({ error: "Geçerli bir tarih/saat girin." });

const sessionSchema = z
  .object({
    title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(150),
    description: z.string().trim().max(4000).default(""),
    location: z.string().trim().min(2, "Konum gerekli.").max(200),
    startsAt: dateTime,
    endsAt: dateTime,
  })
  .refine((v) => v.endsAt > v.startsAt, { path: ["endsAt"], message: "Bitiş, başlangıçtan sonra olmalı." })
  .refine((v) => minutesBetween(v.startsAt, v.endsAt) <= 12 * 60, { path: ["endsAt"], message: "Bir oturum en fazla 12 saat olabilir." });

const staffSchema = z.object({
  staff: z
    .array(z.object({ userId: z.uuid(), role: z.enum(["INSTRUCTOR", "ASSISTANT"]) }))
    .max(10)
    .refine((list) => new Set(list.map((s) => s.userId)).size === list.length, "Aynı kişi iki kez eklenemez."),
});

const EVENT_ROLE_FOR = { INSTRUCTOR: "INSTRUCTOR", ASSISTANT: "ASSISTANT_INSTRUCTOR" } as const;

/** Görevliler etkinlikte ilgili role (eğitmen / yardımcı eğitmen) sahip olmalıdır. */
async function validateStaff(client: Db, eventId: string, staff: z.infer<typeof staffSchema>["staff"]) {
  if (staff.length === 0) return;
  const members = await client.eventMember.findMany({
    where: { eventId, isActive: true, userId: { in: staff.map((s) => s.userId) }, role: { in: ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
    select: { userId: true, role: true },
  });
  for (const s of staff) {
    if (!members.some((m) => m.userId === s.userId && m.role === EVENT_ROLE_FOR[s.role])) {
      throw errors.validation("Görevliler etkinlikte eğitmen veya yardımcı eğitmen olarak atanmış olmalı.");
    }
  }
}

async function notifyChange(
  tx: Db,
  session: { id: string; eventId: string; title: string; startsAt: Date; endsAt: Date; location: string },
  eventName: string,
  change: string,
) {
  const recipients = await tx.eventMember.findMany({
    where: { eventId: session.eventId, isActive: true, role: { in: ["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
    select: { user: { select: { email: true, isActive: true } } },
    distinct: ["userId"],
  });
  const fmt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" });
  const content = emailTemplates.trainingChanged({
    eventName,
    title: session.title,
    change,
    when: `${fmt.format(session.startsAt)} – ${fmt.format(session.endsAt)}`,
    location: session.location,
    link: `${getEnv().APP_URL}/panel/egitim/${session.eventId}`,
  });
  for (const r of recipients) {
    if (!r.user.isActive) continue;
    await enqueueEmail(tx, { to: r.user.email, eventId: session.eventId, entityType: "TrainingSession", entityId: session.id, content });
  }
  return recipients.length;
}

export async function createTrainingSession(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "training.manage");
  const raw = (input ?? {}) as Record<string, unknown>;
  const data = parseInput(sessionSchema, raw);
  const { staff } = parseInput(staffSchema, { staff: raw.staff ?? [] });

  return db.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id: eventId }, select: { status: true } });
    if (!event) throw errors.notFound("Etkinlik bulunamadı.");
    assertWritable(event);
    await validateStaff(tx, eventId, staff);
    const session = await tx.trainingSession.create({
      data: { ...data, eventId, plannedMinutes: minutesBetween(data.startsAt, data.endsAt), staff: { create: staff } },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "training.created",
      entityType: "TrainingSession",
      entityId: session.id,
      metadata: { title: session.title, staff: staff.length },
    });
    return session;
  });
}

/**
 * Oturum güncelleme. Zaman veya konum değişirse katılımcılara ve görevlilere bildirim gider.
 * Hakedişi oluşmuş görevli oturumdan çıkarılamaz (ödeme geçmişi korunur).
 */
export async function updateTrainingSession(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  assertEventPermission(actor, eventId, "training.manage");
  const raw = (input ?? {}) as Record<string, unknown>;
  const data = parseInput(sessionSchema, raw);
  const { staff } = parseInput(staffSchema, { staff: raw.staff ?? [] });

  return db.$transaction(async (tx) => {
    const current = await loadSession(tx, eventId, sessionId);
    assertWritable(current.event);
    if (current.status === "CANCELLED") throw errors.conflict("İptal edilmiş eğitim düzenlenemez.");
    await validateStaff(tx, eventId, staff);

    const removed = current.staff.filter((s) => !staff.some((n) => n.userId === s.userId));
    if (removed.length) {
      const withPayout = await tx.payout.count({ where: { staffId: { in: removed.map((s) => s.id) } } });
      if (withPayout) throw errors.conflict("Hakedişi oluşmuş görevli eğitimden çıkarılamaz.");
      await tx.trainingStaff.deleteMany({ where: { id: { in: removed.map((s) => s.id) } } });
    }
    for (const s of staff) {
      await tx.trainingStaff.upsert({
        where: { sessionId_userId: { sessionId, userId: s.userId } },
        create: { sessionId, userId: s.userId, role: s.role },
        update: { role: s.role },
      });
    }

    const updated = await tx.trainingSession.update({
      where: { id: sessionId },
      data: { ...data, plannedMinutes: minutesBetween(data.startsAt, data.endsAt) },
    });

    const changes: string[] = [];
    if (+current.startsAt !== +updated.startsAt || +current.endsAt !== +updated.endsAt) changes.push("saat değişti");
    if (current.location !== updated.location) changes.push("konum değişti");
    const notified = changes.length ? await notifyChange(tx, updated, current.event.name, changes.join(", ")) : 0;

    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "training.updated",
      entityType: "TrainingSession",
      entityId: sessionId,
      metadata: {
        changes,
        notified,
        from: { startsAt: current.startsAt, endsAt: current.endsAt, location: current.location },
      },
    });
    return updated;
  });
}

export async function cancelTrainingSession(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  assertEventPermission(actor, eventId, "training.manage");
  const { reason } = parseInput(z.object({ reason: z.string().trim().min(5, "İptal gerekçesi en az 5 karakter.").max(500) }), input);

  await db.$transaction(async (tx) => {
    const current = await loadSession(tx, eventId, sessionId);
    assertWritable(current.event);
    if (current.status === "CANCELLED") throw errors.conflict("Eğitim zaten iptal edilmiş.");
    const updated = await tx.trainingSession.update({ where: { id: sessionId }, data: { status: "CANCELLED", cancelReason: reason } });
    // İptal edilen oturumun açık QR kodları geçersiz kılınır.
    await tx.attendanceQrCode.updateMany({ where: { sessionId, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
    const notified = await notifyChange(tx, updated, current.event.name, `eğitim iptal edildi (${reason})`);
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "training.cancelled",
      entityType: "TrainingSession",
      entityId: sessionId,
      metadata: { reason, notified },
    });
  });
}

/** Takvim: etkinlik üyelerinin hepsi görebilir; görevli olduğu oturumlar işaretlenir. */
export async function listTrainingSessions(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "event.viewInternal");
  const sessions = await db.trainingSession.findMany({
    where: { eventId },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      title: true,
      description: true,
      location: true,
      startsAt: true,
      endsAt: true,
      plannedMinutes: true,
      status: true,
      cancelReason: true,
      staff: { select: { userId: true, role: true, user: { select: { fullName: true } } } },
      _count: { select: { materials: true, questions: true } },
    },
  });
  return sessions.map((s) => ({ ...s, isMine: s.staff.some((st) => st.userId === actor.userId) }));
}

/** Görevli atanabilecek kişiler (etkinliğin eğitmen ve yardımcı eğitmenleri). */
export async function listAssignableStaff(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "training.manage");
  const members = await db.eventMember.findMany({
    where: { eventId, isActive: true, role: { in: ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
    select: { role: true, user: { select: { id: true, fullName: true } } },
    orderBy: { user: { fullName: "asc" } },
  });
  return members.map((m) => ({
    userId: m.user.id,
    fullName: m.user.fullName,
    role: m.role === "INSTRUCTOR" ? ("INSTRUCTOR" as const) : ("ASSISTANT" as const),
  }));
}

/** Kullanıcının eğitim bölümüne erişebildiği etkinlikler (üst menü için). */
export async function listTrainingEventsForActor(actor: Actor) {
  const events = await db.event.findMany({
    where: actor.isSystemAdmin
      ? { status: { in: ["PUBLISHED", "ARCHIVED"] } }
      : { id: { in: actor.roles.filter((r) => r.isActive).map((r) => r.eventId) } },
    select: { id: true, name: true, year: true, status: true },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
  });
  return events.filter((e) => hasEventPermission(actor, e.id, "event.viewInternal"));
}
