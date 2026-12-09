import "server-only";
import type { Db } from "@/server/db";
import type { EventStatus } from "@/generated/prisma/enums";

/**
 * Veri erişim katmanı: yalnızca sorgular. Yetki ve iş kuralı bilmez.
 * Her fonksiyon Db (istemci veya transaction) alır; böylece servis katmanı transaction sınırını belirler.
 */

const publicThemeSelect = {
  id: true,
  version: true,
  primaryColor: true,
  secondaryColor: true,
  backgroundColor: true,
  fontFamily: true,
  layout: true,
} as const;

export function findPublicEvents(client: Db) {
  return client.event.findMany({
    where: { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      year: true,
      description: true,
      location: true,
      status: true,
      phases: { where: { isVisible: true }, orderBy: { startsAt: "asc" } },
      activeTheme: { select: publicThemeSelect },
    },
  });
}

export function findPublicEventBySlug(client: Db, slug: string) {
  return client.event.findFirst({
    where: { slug, status: { in: ["PUBLISHED", "ARCHIVED"] } },
    select: {
      id: true,
      slug: true,
      name: true,
      year: true,
      description: true,
      location: true,
      contactEmail: true,
      contactPhone: true,
      rules: true,
      status: true,
      decisionsPublishedAt: true,
      phases: { where: { isVisible: true }, orderBy: { startsAt: "asc" } },
      quotas: { select: { category: true, seats: true } },
      faqs: { orderBy: { order: "asc" }, select: { id: true, question: true, answer: true } },
      activeTheme: { select: publicThemeSelect },
    },
  });
}

/** Panel listesi: sistem yöneticisi tümünü, diğerleri yalnızca üyesi olduklarını görür. */
export function findEventsForMember(client: Db, userId: string | null) {
  return client.event.findMany({
    where: userId ? { members: { some: { userId, isActive: true } } } : {},
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      year: true,
      status: true,
      _count: { select: { applications: true } },
      members: userId ? { where: { userId, isActive: true }, select: { role: true } } : false,
    },
  });
}

export function findEventForUpdate(client: Db, eventId: string) {
  return client.event.findUnique({
    where: { id: eventId },
    select: { id: true, status: true, slug: true, _count: { select: { applications: true } } },
  });
}

export function findEventWithConfig(client: Db, eventId: string) {
  return client.event.findUnique({
    where: { id: eventId },
    include: {
      quotas: true,
      fieldConfigs: true,
      criteria: true,
      faqs: true,
      activeTheme: true,
      members: { where: { role: "ORGANIZER", isActive: true } },
    },
  });
}

export async function nextThemeVersion(client: Db, eventId: string): Promise<number> {
  const latest = await client.eventTheme.aggregate({ where: { eventId }, _max: { version: true } });
  return (latest._max.version ?? 0) + 1;
}

export function updateEventStatus(client: Db, eventId: string, status: EventStatus) {
  const now = new Date();
  return client.event.update({
    where: { id: eventId },
    data: {
      status,
      ...(status === "PUBLISHED" ? { publishedAt: now } : {}),
      ...(status === "ARCHIVED" ? { archivedAt: now } : {}),
    },
    select: { id: true, status: true },
  });
}

export async function slugExists(client: Db, slug: string): Promise<boolean> {
  return (await client.event.count({ where: { slug } })) > 0;
}
