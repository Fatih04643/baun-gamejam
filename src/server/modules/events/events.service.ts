import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import {
  hasEventPermission,
  hasGlobalPermission,
  type Actor,
  type EventPermission,
} from "@/server/auth/permissions";
import { slugify } from "@/lib/slug";
import { emailField } from "@/lib/validation";
import type { EventRole, Prisma } from "@/generated/prisma/client";
import * as repo from "./events.repository";
import { checkStatusTransition, isReadOnly } from "./events.rules";
import { DEFAULT_CRITERIA, DEFAULT_FIELD_CONFIGS, DEFAULT_THEME } from "./events.defaults";
import { DEFAULT_EVENT_SETTINGS } from "./event-settings";
import {
  copyEventSchema,
  createEventSchema,
  statusChangeSchema,
  themeSchema,
  updateEventSchema,
} from "./events.schemas";

/**
 * Etkinlik iş mantığı. Yetki kontrolü burada yapılır; böylece hangi arayüzden (Server Action, API)
 * çağrılırsa çağrılsın atlanamaz.
 */

function assertEventPermission(actor: Actor, eventId: string, permission: EventPermission) {
  if (!hasEventPermission(actor, eventId, permission)) throw errors.forbidden();
}

async function loadMutableEvent(client: Db, eventId: string) {
  const event = await repo.findEventForUpdate(client, eventId);
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  if (isReadOnly(event.status)) throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
  return event;
}

async function uniqueSlug(client: Db, base: string): Promise<string> {
  const root = base || "etkinlik";
  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? root : `${root}-${i}`;
    if (!(await repo.slugExists(client, candidate))) return candidate;
  }
  throw errors.conflict("Uygun bir kısa ad bulunamadı; lütfen elle belirleyin.");
}

// ───────────────────────────── Okuma ─────────────────────────────

export function listPublicEvents() {
  return repo.findPublicEvents(db);
}

export async function getPublicEvent(slug: string) {
  return repo.findPublicEventBySlug(db, slug);
}

export function listEventsForActor(actor: Actor) {
  return repo.findEventsForMember(db, actor.isSystemAdmin ? null : actor.userId);
}

// ───────────────────────────── Oluşturma ─────────────────────────────

export async function createEvent(actor: Actor, input: unknown) {
  if (!hasGlobalPermission(actor, "event.create")) throw errors.forbidden();
  const data = parseInput(createEventSchema, input);

  return db.$transaction(async (tx) => {
    const slug = data.slug ?? (await uniqueSlug(tx, slugify(`${data.name} ${data.year}`)));

    const event = await tx.event.create({
      data: {
        slug,
        name: data.name,
        year: data.year,
        description: data.description,
        location: data.location,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone,
        rules: data.rules,
        settings: DEFAULT_EVENT_SETTINGS as Prisma.InputJsonValue,
        createdById: actor.userId,
        quotas: {
          create: (["PROGRAMMER", "DESIGNER"] as const).map((category) => ({
            category,
            seats: data.quotas[category].seats,
            waitlistSize: data.quotas[category].waitlistSize,
          })),
        },
        phases: { create: data.phases },
        fieldConfigs: { create: DEFAULT_FIELD_CONFIGS.map((f) => ({ ...f })) },
        criteria: { create: DEFAULT_CRITERIA.map((c) => ({ ...c })) },
      },
    });

    const theme = await tx.eventTheme.create({
      data: { eventId: event.id, version: 1, createdById: actor.userId, ...DEFAULT_THEME, layout: { ...DEFAULT_THEME.layout, sections: [...DEFAULT_THEME.layout.sections] } },
    });
    await tx.event.update({ where: { id: event.id }, data: { activeThemeId: theme.id } });

    await writeAudit(tx, {
      actorId: actor.userId,
      eventId: event.id,
      action: "event.created",
      entityType: "Event",
      entityId: event.id,
      metadata: { name: data.name, year: data.year },
    });
    return { id: event.id, slug: event.slug };
  });
}

/**
 * Önceki etkinliğin ayarlarından yeni taslak etkinlik oluşturur: kontenjan, ayarlar, form alanları,
 * kriterler, SSS, organizatörler ve aktif tema kopyalanır. Tarihler kopyalanmaz (yeni takvim girilmeli).
 * Kaynak etkinlik hiçbir şekilde değiştirilmez.
 */
export async function copyEvent(actor: Actor, input: unknown) {
  const data = parseInput(copyEventSchema, input);
  const canCopy =
    hasGlobalPermission(actor, "event.create") || hasEventPermission(actor, data.sourceEventId, "event.update");
  if (!canCopy) throw errors.forbidden();

  return db.$transaction(async (tx) => {
    const source = await repo.findEventWithConfig(tx, data.sourceEventId);
    if (!source) throw errors.notFound("Kaynak etkinlik bulunamadı.");

    const slug = await uniqueSlug(tx, slugify(`${data.name} ${data.year}`));
    const organizerIds = new Set(source.members.map((m) => m.userId));
    if (!actor.isSystemAdmin) organizerIds.add(actor.userId);

    const event = await tx.event.create({
      data: {
        slug,
        name: data.name,
        year: data.year,
        description: source.description,
        location: source.location,
        contactEmail: source.contactEmail,
        contactPhone: source.contactPhone,
        rules: source.rules,
        settings: source.settings as Prisma.InputJsonValue,
        copiedFromId: source.id,
        createdById: actor.userId,
        quotas: {
          create: source.quotas.map(({ category, seats, waitlistSize }) => ({ category, seats, waitlistSize })),
        },
        fieldConfigs: {
          create: source.fieldConfigs.map(({ key, label, type, isEnabled, isRequired, options, order }) => ({
            key, label, type, isEnabled, isRequired, order, options: options as Prisma.InputJsonValue,
          })),
        },
        criteria: {
          create: source.criteria.map(({ key, name, weight, minScore, maxScore, order, isActive }) => ({
            key, name, weight, minScore, maxScore, order, isActive,
          })),
        },
        faqs: { create: source.faqs.map(({ question, answer, order }) => ({ question, answer, order })) },
        members: {
          create: [...organizerIds].map((userId) => ({
            userId,
            role: "ORGANIZER" as const,
            assignedById: actor.userId,
          })),
        },
      },
    });

    const t = source.activeTheme;
    const theme = await tx.eventTheme.create({
      data: {
        eventId: event.id,
        version: 1,
        createdById: actor.userId,
        primaryColor: t?.primaryColor ?? DEFAULT_THEME.primaryColor,
        secondaryColor: t?.secondaryColor ?? DEFAULT_THEME.secondaryColor,
        backgroundColor: t?.backgroundColor ?? DEFAULT_THEME.backgroundColor,
        fontFamily: t?.fontFamily ?? DEFAULT_THEME.fontFamily,
        layout: (t?.layout ?? DEFAULT_THEME.layout) as Prisma.InputJsonValue,
        // Dosyalar değişmez nesnelerdir; aynı dosyaya referans vermek eski temayı etkilemez.
        logoFileId: t?.logoFileId,
        coverFileId: t?.coverFileId,
        backgroundFileId: t?.backgroundFileId,
      },
    });
    await tx.event.update({ where: { id: event.id }, data: { activeThemeId: theme.id } });

    await writeAudit(tx, {
      actorId: actor.userId,
      eventId: event.id,
      action: "event.copied",
      entityType: "Event",
      entityId: event.id,
      metadata: { sourceEventId: source.id },
    });
    return { id: event.id, slug: event.slug };
  });
}

// ───────────────────────────── Güncelleme ─────────────────────────────

export async function updateEvent(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "event.update");
  const data = parseInput(updateEventSchema, input);

  return db.$transaction(async (tx) => {
    await loadMutableEvent(tx, eventId);
    const { quotas, phases, settings, ...fields } = data;

    await tx.event.update({
      where: { id: eventId },
      data: { ...fields, ...(settings ? { settings: settings as Prisma.InputJsonValue } : {}) },
    });

    if (quotas) {
      for (const category of ["PROGRAMMER", "DESIGNER"] as const) {
        // Kontenjan, halihazırda kabul edilmiş kişi sayısının altına düşürülemez.
        const taken = await tx.participationInvitation.count({
          where: {
            status: { in: ["PENDING", "CONFIRMED"] },
            application: { eventId, category },
          },
        });
        if (quotas[category].seats < taken) {
          throw errors.conflict(`Kontenjan, kabul edilmiş ${taken} kişinin altına düşürülemez.`);
        }
        await tx.eventQuota.upsert({
          where: { eventId_category: { eventId, category } },
          create: { eventId, category, ...quotas[category] },
          update: quotas[category],
        });
      }
    }

    if (phases) {
      for (const phase of phases) {
        await tx.eventPhase.upsert({
          where: { eventId_type: { eventId, type: phase.type } },
          create: { eventId, ...phase },
          update: phase,
        });
      }
    }

    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "event.updated",
      entityType: "Event",
      entityId: eventId,
      metadata: { fields: Object.keys(data) },
    });
  });
}

export async function changeEventStatus(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "event.changeStatus");
  const { status } = parseInput(statusChangeSchema, input);

  return db.$transaction(async (tx) => {
    // Satır kilidi: aynı anda iki durum değişikliği birbirini ezmesin.
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: {
        status: true,
        _count: { select: { applications: true } },
        phases: { where: { type: "APPLICATION" }, select: { id: true } },
        quotas: { select: { seats: true } },
      },
    });
    if (!event) throw errors.notFound("Etkinlik bulunamadı.");

    const problem = checkStatusTransition(event.status, status, {
      applicationCount: event._count.applications,
      hasApplicationPhase: event.phases.length > 0,
      totalSeats: event.quotas.reduce((sum, q) => sum + q.seats, 0),
    });
    if (problem) throw errors.conflict(problem);

    await repo.updateEventStatus(tx, eventId, status);
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "event.statusChanged",
      entityType: "Event",
      entityId: eventId,
      metadata: { from: event.status, to: status },
    });
  });
}

/**
 * Yeni tema SÜRÜMÜ ekler ve aktif yapar. Eski sürümler silinmez/değiştirilmez;
 * bu sayede geçmiş temalar korunur ve arşiv sayfaları etkilenmez (kabul testi 20).
 */
export async function publishTheme(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "event.manageTheme");
  const data = parseInput(themeSchema, input);

  return db.$transaction(async (tx) => {
    await loadMutableEvent(tx, eventId);
    const version = await repo.nextThemeVersion(tx, eventId);
    // (eventId, version) benzersiz: eş zamanlı iki kayıt varsa biri CONFLICT alır.
    const theme = await tx.eventTheme.create({
      data: { eventId, version, createdById: actor.userId, ...data },
    });
    await tx.event.update({ where: { id: eventId }, data: { activeThemeId: theme.id } });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "event.themePublished",
      entityType: "EventTheme",
      entityId: theme.id,
      metadata: { version },
    });
    return { themeId: theme.id, version };
  });
}

// ───────────────────────────── Üyeler ─────────────────────────────

const assignableRoles = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] as const satisfies readonly EventRole[];

const assignMemberSchema = z.object({
  email: emailField(),
  // Katılımcılar yalnızca kabul süreciyle eklenir; buradan atanamaz.
  role: z.enum(assignableRoles),
});

export async function assignMember(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "event.manageMembers");
  const data = parseInput(assignMemberSchema, input);

  return db.$transaction(async (tx) => {
    await loadMutableEvent(tx, eventId);
    const user = await tx.user.findUnique({ where: { email: data.email }, select: { id: true, isActive: true } });
    if (!user || !user.isActive) throw errors.notFound("Bu e-postaya sahip aktif bir kullanıcı yok.");

    const existing = await tx.eventMember.findUnique({
      where: { eventId_userId_role: { eventId, userId: user.id, role: data.role } },
    });
    if (existing?.isActive) throw errors.conflict("Kullanıcı bu role zaten atanmış.");

    const member = existing
      ? await tx.eventMember.update({ where: { id: existing.id }, data: { isActive: true, assignedById: actor.userId } })
      : await tx.eventMember.create({
          data: { eventId, userId: user.id, role: data.role, assignedById: actor.userId },
        });

    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "event.memberAssigned",
      entityType: "EventMember",
      entityId: member.id,
      metadata: { userId: user.id, role: data.role },
    });
    return { memberId: member.id };
  });
}

/** Üyelik silinmez, pasifleştirilir: yetkiler anında kalkar, geçmiş korunur. */
export async function removeMember(actor: Actor, eventId: string, memberId: string) {
  assertEventPermission(actor, eventId, "event.manageMembers");

  return db.$transaction(async (tx) => {
    await loadMutableEvent(tx, eventId);
    const member = await tx.eventMember.findFirst({ where: { id: memberId, eventId, isActive: true } });
    // IDOR koruması: üyelik başka bir etkinliğe aitse "bulunamadı" döner.
    if (!member) throw errors.notFound("Üyelik bulunamadı.");

    if (member.role === "ORGANIZER") {
      const organizers = await tx.eventMember.count({ where: { eventId, role: "ORGANIZER", isActive: true } });
      if (organizers <= 1 && !actor.isSystemAdmin) {
        throw errors.conflict("Etkinliğin son organizatörü kaldırılamaz.");
      }
    }

    await tx.eventMember.update({ where: { id: member.id }, data: { isActive: false } });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "event.memberRemoved",
      entityType: "EventMember",
      entityId: member.id,
      metadata: { userId: member.userId, role: member.role },
    });
  });
}
