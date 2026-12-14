import "server-only";
import { z } from "zod";
import type { EventRole } from "@/generated/prisma/enums";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates, type EmailContent } from "@/server/email/templates";
import { getEnv } from "@/server/env";

/**
 * Duyuru ve bildirim (madde 14).
 *  - Duyuru etkinliğe ve role göre hedeflenir; planlanan zamanda arka plan işi yayınlar (uygulama içi bildirim + isteğe bağlı e-posta).
 *  - Yayınlama koşullu güncellemeyle "sahiplenilir": iki işçi aynı anda çalışsa bile duyuru bir kez dağıtılır.
 *  - Bildirimde `dedupeKey` (kullanıcı başına benzersiz) aynı hatırlatmanın iki kez gitmesini veritabanında engeller.
 *  - Kullanıcı yalnızca kendi bildirimlerini görür ve okundu işaretler (userId oturumdan).
 */

const ROLES = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"] as const;

export interface NotifyInput {
  eventId?: string | null;
  kind: string;
  title: string;
  body?: string;
  /** Site içi göreli yol (ör. /panel/jam/…). */
  link?: string | null;
  dedupeKey?: string | null;
  /** Verilirse bildirimi YENİ oluşturulan kişilere e-posta da gönderilir. */
  email?: (user: { fullName: string }) => EmailContent;
}

/**
 * Kullanıcılara uygulama içi bildirim yazar. Aynı dedupeKey ile daha önce bildirim almış kişi atlanır;
 * e-posta yalnızca yeni bildirim oluşan kişilere gider. Dönen değer: bildirim oluşturulan kişi sayısı.
 */
export async function notifyUsers(client: Db, userIds: readonly string[], input: NotifyInput): Promise<number> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return 0;
  const created = await client.notification.createManyAndReturn({
    data: unique.map((userId) => ({
      userId,
      eventId: input.eventId ?? null,
      kind: input.kind,
      title: input.title.slice(0, 200),
      body: input.body ?? "",
      link: input.link ?? null,
      dedupeKey: input.dedupeKey ?? null,
    })),
    skipDuplicates: true,
    select: { userId: true },
  });
  if (input.email && created.length) {
    const users = await client.user.findMany({
      where: { id: { in: created.map((c) => c.userId) }, isActive: true },
      select: { email: true, fullName: true },
    });
    for (const user of users) {
      await enqueueEmail(client, { to: user.email, content: input.email(user), eventId: input.eventId ?? null, entityType: "Notification" });
    }
  }
  return created.length;
}

// ───────────── Kullanıcının bildirimleri ─────────────

export async function listMyNotifications(actor: Actor, options: { page?: number; unreadOnly?: boolean } = {}) {
  const pageSize = 20;
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const where = { userId: actor.userId, ...(options.unreadOnly ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, kind: true, title: true, body: true, link: true, readAt: true, createdAt: true, event: { select: { name: true } } },
    }),
    db.notification.count({ where }),
    db.notification.count({ where: { userId: actor.userId, readAt: null } }),
  ]);
  return { items, total, unread, page, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export function countUnread(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

/** Tek bildirimi (veya `all` ile tümünü) okundu işaretler. Başkasının bildirimi "bulunamadı" sayılır. */
export async function markNotificationsRead(actor: Actor, target: string | "all") {
  if (target === "all") {
    const result = await db.notification.updateMany({ where: { userId: actor.userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: result.count };
  }
  const id = z.uuid().safeParse(target);
  if (!id.success) throw errors.notFound("Bildirim bulunamadı.");
  const result = await db.notification.updateMany({
    where: { id: id.data, userId: actor.userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count === 0) {
    const exists = await db.notification.count({ where: { id: id.data, userId: actor.userId } });
    if (!exists) throw errors.notFound("Bildirim bulunamadı.");
  }
  return { updated: result.count };
}

// ───────────── Duyurular ─────────────

const announcementSchema = z
  .object({
    title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(150),
    body: z.string().trim().min(10, "Metin en az 10 karakter olmalı.").max(5000),
    audience: z.array(z.enum(ROLES)).max(ROLES.length).default([]),
    isPublic: z.boolean().default(false),
    sendEmail: z.boolean().default(false),
    /** Boşsa hemen yayınlanır. */
    publishAt: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .refine((v) => !v.isPublic || v.audience.length === 0, {
    message: "Herkese açık duyuru belirli rollere sınırlanamaz.",
    path: ["audience"],
  });

async function loadManageableEvent(actor: Actor, eventId: string) {
  const id = z.uuid().safeParse(eventId);
  if (!id.success) throw errors.notFound("Etkinlik bulunamadı.");
  assertEventPermission(actor, id.data, "announcement.manage");
  const event = await db.event.findUnique({ where: { id: id.data }, select: { id: true, status: true } });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlikte duyuru yapılamaz.");
  return event;
}

export async function saveAnnouncement(actor: Actor, eventId: string, announcementId: string | null, input: unknown) {
  const event = await loadManageableEvent(actor, eventId);
  const data = parseInput(announcementSchema, input);
  const publishAt = data.publishAt ? new Date(data.publishAt) : new Date();
  const values = {
    title: data.title,
    body: data.body,
    audience: data.audience as EventRole[],
    isPublic: data.isPublic,
    sendEmail: data.sendEmail,
    publishAt,
  };

  const saved = await db.$transaction(async (tx) => {
    let record;
    if (announcementId) {
      const id = z.uuid().safeParse(announcementId);
      if (!id.success) throw errors.notFound("Duyuru bulunamadı.");
      // Yayınlanmış duyuru değiştirilmez (bildirim ve e-postalar gitmiş olur).
      const updated = await tx.announcement.updateMany({
        where: { id: id.data, eventId: event.id, publishedAt: null },
        data: values,
      });
      if (updated.count === 0) throw errors.conflict("Duyuru bulunamadı veya yayınlandığı için değiştirilemez.");
      record = { id: id.data };
    } else {
      record = await tx.announcement.create({ data: { ...values, eventId: event.id, createdById: actor.userId }, select: { id: true } });
    }
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId: event.id,
      action: announcementId ? "announcement.update" : "announcement.create",
      entityType: "Announcement",
      entityId: record.id,
      metadata: { title: data.title, audience: data.audience, publishAt: publishAt.toISOString(), sendEmail: data.sendEmail },
    });
    return record;
  });

  // Hemen yayınlanacaksa işçiyi beklemeden dağıt.
  if (publishAt <= new Date()) await publishDueAnnouncements();
  return saved;
}

export async function deleteAnnouncement(actor: Actor, eventId: string, announcementId: string) {
  const event = await loadManageableEvent(actor, eventId);
  const id = z.uuid().safeParse(announcementId);
  if (!id.success) throw errors.notFound("Duyuru bulunamadı.");
  await db.$transaction(async (tx) => {
    const deleted = await tx.announcement.deleteMany({ where: { id: id.data, eventId: event.id, publishedAt: null } });
    if (deleted.count === 0) throw errors.conflict("Duyuru bulunamadı veya yayınlandığı için silinemez.");
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "announcement.delete", entityType: "Announcement", entityId: id.data });
  });
}

export async function listAnnouncementsForManager(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "announcement.manage");
  return db.announcement.findMany({
    where: { eventId },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "first" } }, { publishAt: "desc" }],
    select: {
      id: true, title: true, body: true, audience: true, isPublic: true, sendEmail: true, publishAt: true, publishedAt: true,
      createdBy: { select: { fullName: true } },
    },
  });
}

/** Kullanıcının üyesi olduğu etkinliklerde, rolüne yönelik yayınlanmış duyurular. */
export async function listMyAnnouncements(actor: Actor, options: { eventId?: string; take?: number } = {}) {
  const roles = actor.roles.filter((r) => r.isActive && (!options.eventId || r.eventId === options.eventId));
  if (roles.length === 0 && !actor.isSystemAdmin) return [];
  const byEvent = new Map<string, EventRole[]>();
  for (const r of roles) byEvent.set(r.eventId, [...(byEvent.get(r.eventId) ?? []), r.role]);
  const items = await db.announcement.findMany({
    where: {
      publishedAt: { not: null },
      ...(options.eventId ? { eventId: options.eventId } : { eventId: { in: [...byEvent.keys()] } }),
    },
    orderBy: { publishedAt: "desc" },
    take: 100,
    select: { id: true, eventId: true, title: true, body: true, audience: true, publishedAt: true, event: { select: { name: true } } },
  });
  return items
    .filter((a) => {
      if (actor.isSystemAdmin || a.audience.length === 0) return true;
      const mine = byEvent.get(a.eventId ?? "") ?? [];
      return a.audience.some((role) => mine.includes(role));
    })
    .slice(0, options.take ?? 20);
}

/** Etkinlik sayfasında gösterilen herkese açık duyurular. */
export function listPublicAnnouncements(eventId: string, take = 5) {
  return db.announcement.findMany({
    where: { eventId, isPublic: true, publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
    take,
    select: { id: true, title: true, body: true, publishedAt: true },
  });
}

/**
 * Zamanı gelen duyuruları yayınlar (arka plan işi ve anında yayın). Her duyuru koşullu güncellemeyle
 * sahiplenilir; sahiplenme ile dağıtım aynı transaction'dadır (dağıtım başarısızsa duyuru yayınlanmamış kalır).
 */
export async function publishDueAnnouncements(now = new Date()) {
  const due = await db.announcement.findMany({
    where: { publishedAt: null, publishAt: { lte: now } },
    select: { id: true },
    take: 20,
  });
  let published = 0;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const claimed = await tx.announcement.updateMany({ where: { id, publishedAt: null }, data: { publishedAt: now } });
      if (claimed.count === 0) return;
      const a = await tx.announcement.findUniqueOrThrow({
        where: { id },
        select: { eventId: true, title: true, body: true, audience: true, sendEmail: true, event: { select: { name: true, slug: true } } },
      });
      if (!a.eventId || !a.event) return;
      const members = await tx.eventMember.findMany({
        where: { eventId: a.eventId, isActive: true, ...(a.audience.length ? { role: { in: a.audience } } : {}) },
        select: { userId: true },
      });
      const link = `/panel/duyurular`;
      const eventName = a.event.name;
      await notifyUsers(tx, members.map((m) => m.userId), {
        eventId: a.eventId,
        kind: "announcement",
        title: a.title,
        body: a.body.slice(0, 500),
        link,
        dedupeKey: `announcement:${id}`,
        email: a.sendEmail
          ? () => emailTemplates.announcement({ eventName, title: a.title, body: a.body, link: `${getEnv().APP_URL}${link}` })
          : undefined,
      });
      published++;
    });
  }
  return { published };
}

/** Kullanıcının panelde görebileceği etkinlik listesi (duyuru filtresi için). */
export function canSeeEventAnnouncements(actor: Actor, eventId: string) {
  return hasEventPermission(actor, eventId, "event.viewInternal");
}
