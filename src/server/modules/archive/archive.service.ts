import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { getPublicJam } from "../jam/jam.service";
import { getPublicResults } from "../jam/jury.service";

/**
 * Etkinlik arşivi (madde 18).
 *  - Arşiv yalnızca YAYINLANMIŞ veya ARŞİVLENMİŞ etkinlikleri gösterir; taslaklar görünmez.
 *  - Genel arşivde kişisel veri yayımlanmaz: yalnızca ad-soyad (takım/görev listesi) ve toplu sayılar.
 *    E-posta, öğrenci no, telefon, not ortalaması, transkript, puan ayrıntısı, ücret ASLA seçilmez.
 *  - Arşiv kendi görsel temasıyla (etkinliğin aktif tema sürümü) gösterilir; yeni etkinlik veya yeni tema sürümü
 *    eski etkinliğin kayıtlarını değiştirmez (tema satırları değişmez, sonuçlar ve belgeler dondurulmuştur).
 */

const PAGE_SIZE = 12;

export const archiveFilterSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(500).default(1).catch(1),
});

export async function searchArchive(raw: unknown) {
  const f = archiveFilterSchema.parse(raw ?? {});
  const where: Prisma.EventWhereInput = {
    status: { in: ["PUBLISHED", "ARCHIVED"] },
    ...(f.year ? { year: f.year } : {}),
    ...(f.q ? { OR: [{ name: { contains: f.q, mode: "insensitive" } }, { description: { contains: f.q, mode: "insensitive" } }] } : {}),
  };
  const [events, total, years] = await Promise.all([
    db.event.findMany({
      where,
      orderBy: [{ year: "desc" }, { createdAt: "desc" }],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, slug: true, name: true, year: true, status: true, description: true, location: true,
        activeTheme: { select: { primaryColor: true, backgroundColor: true } },
        _count: { select: { games: { where: { publishedAt: { not: null } } }, teams: { where: { isActive: true } } } },
      },
    }),
    db.event.count({ where }),
    db.event.groupBy({ by: ["year"], where: { status: { in: ["PUBLISHED", "ARCHIVED"] } }, orderBy: { year: "desc" } }),
  ]);
  return { filter: f, events, total, page: f.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), years: years.map((y) => y.year) };
}

/** Etkinlik sayfasında gösterilen arşiv bölümleri (yalnızca genel bilgiler). */
export async function getEventArchive(eventId: string) {
  const now = new Date();
  const [members, teams, sponsors, trainings, jam, results, photos, stats] = await Promise.all([
    db.eventMember.findMany({
      where: { eventId, isActive: true, role: { in: ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] } },
      orderBy: { user: { fullName: "asc" } },
      select: { role: true, user: { select: { fullName: true } } },
    }),
    db.team.findMany({
      where: { eventId, isActive: true },
      orderBy: { number: "asc" },
      select: {
        id: true, name: true, number: true, logoFileId: true,
        members: { where: { isActive: true }, orderBy: { user: { fullName: "asc" } }, select: { user: { select: { fullName: true } } } },
        game: { select: { slug: true, title: true, publishedAt: true } },
      },
    }),
    db.sponsor.findMany({ where: { eventId, isPublic: true }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true, url: true, logoFileId: true } }),
    db.trainingSession.findMany({ where: { eventId, status: "SCHEDULED" }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, endsAt: true, location: true } }),
    getPublicJam(eventId),
    getPublicResults(eventId),
    db.mediaItem.findMany({
      where: { eventId, visibility: "PUBLIC", status: "VISIBLE" },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { id: true, kind: true, thumbFileId: true, videoUrl: true, caption: true },
    }),
    Promise.all([
      db.application.count({ where: { eventId } }),
      db.eventMember.count({ where: { eventId, role: "PARTICIPANT", isActive: true } }),
      db.game.count({ where: { eventId, publishedAt: { not: null } } }),
      db.trainingSession.aggregate({ where: { eventId, status: "SCHEDULED", startsAt: { lte: now } }, _sum: { plannedMinutes: true } }),
      db.mediaItem.count({ where: { eventId, visibility: "PUBLIC", status: "VISIBLE" } }),
      db.publicVote.count({ where: { eventId, confirmedAt: { not: null } } }),
    ]),
  ]);
  const byRole = (role: string) => members.filter((m) => m.role === role).map((m) => m.user.fullName);
  const [applications, participants, games, minutes, photoCount, votes] = stats;
  return {
    people: {
      organizers: byRole("ORGANIZER"),
      instructors: byRole("INSTRUCTOR"),
      assistants: byRole("ASSISTANT_INSTRUCTOR"),
      jury: byRole("JURY"),
    },
    teams: teams.map((t) => ({
      id: t.id, name: t.name, number: t.number, logoFileId: t.game?.publishedAt ? t.logoFileId : null,
      members: t.members.map((m) => m.user.fullName),
      game: t.game?.publishedAt ? { slug: t.game.slug, title: t.game.title } : null,
    })),
    sponsors,
    trainings,
    theme: jam?.theme ? { title: jam.theme.title, description: jam.theme.description } : null,
    jam: jam ? { startsAt: jam.startsAt, endsAt: jam.endsAt } : null,
    results,
    photos,
    stats: {
      applications,
      participants,
      teams: teams.length,
      games,
      trainingHours: Math.round((minutes._sum.plannedMinutes ?? 0) / 6) / 10,
      photos: photoCount,
      votes,
    },
  };
}
