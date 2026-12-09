import { db } from "@/server/db";
import { issueToken } from "@/server/auth/one-time-tokens";
import type { Actor } from "@/server/auth/permissions";
import { submitApplication } from "@/server/modules/applications/applicant.service";
import { DEFAULT_EVENT_SETTINGS } from "@/server/modules/events/event-settings";

export { db };

/** Tüm tabloları boşaltır (migrasyon tablosu hariç). */
export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface Fixture {
  eventId: string;
  slug: string;
  facultyId: string;
  departmentId: string;
  organizer: Actor;
  criteria: { id: string; key: string }[];
}

/** Başvuruya açık, yayında bir etkinlik + organizatör + kriterler. */
export async function createEventFixture(options: { programmerSeats?: number; waitlist?: number } = {}): Promise<Fixture> {
  const id = uniq();
  const faculty = await db.faculty.create({ data: { name: `Fakülte ${id}` } });
  const department = await db.department.create({ data: { facultyId: faculty.id, name: "Bilgisayar Mühendisliği" } });
  const now = Date.now();
  const event = await db.event.create({
    data: {
      slug: `test-${id}`,
      name: `Test Jam ${id}`,
      year: 2026,
      description: "Test etkinliği",
      status: "PUBLISHED",
      settings: DEFAULT_EVENT_SETTINGS as object,
      phases: {
        create: [{ type: "APPLICATION", startsAt: new Date(now - 86_400_000), endsAt: new Date(now + 10 * 86_400_000) }],
      },
      quotas: {
        create: [
          { category: "PROGRAMMER", seats: options.programmerSeats ?? 2, waitlistSize: options.waitlist ?? 2 },
          { category: "DESIGNER", seats: 1, waitlistSize: 1 },
        ],
      },
      criteria: {
        create: [
          { key: "experience", name: "Deneyim", weight: 60, minScore: 0, maxScore: 10, order: 0 },
          { key: "motivation", name: "Motivasyon", weight: 40, minScore: 0, maxScore: 10, order: 1 },
        ],
      },
    },
    include: { criteria: { select: { id: true, key: true } } },
  });
  const user = await db.user.create({ data: { email: `org-${id}@balikesir.edu.tr`, fullName: "Organizatör" } });
  await db.eventMember.create({ data: { eventId: event.id, userId: user.id, role: "ORGANIZER" } });

  return {
    eventId: event.id,
    slug: event.slug,
    facultyId: faculty.id,
    departmentId: department.id,
    organizer: { userId: user.id, isSystemAdmin: false, roles: [{ eventId: event.id, role: "ORGANIZER", isActive: true }] },
    criteria: event.criteria,
  };
}

export async function createUserActor(roles: Actor["roles"] = []): Promise<Actor> {
  const user = await db.user.create({ data: { email: `u-${uniq()}@balikesir.edu.tr`, fullName: "Kullanıcı" } });
  return { userId: user.id, isSystemAdmin: false, roles };
}

export const pdfFile = (body = "1 0 obj << /Type /Catalog >> endobj") =>
  new File([`%PDF-1.7\n${body}\n%%EOF`], "transkript.pdf", { type: "application/pdf" });

/** E-posta doğrulaması yapılmış gibi erişim token'ı üretip başvuru gönderir. */
export async function apply(
  f: Fixture,
  overrides: { email?: string; studentNumber?: string; category?: "PROGRAMMER" | "DESIGNER"; classYear?: number; transcript?: File } = {},
) {
  const n = uniq();
  const email = overrides.email ?? `s${n}@ogr.balikesir.edu.tr`;
  const access = await issueToken(db, { purpose: "APPLICATION_ACCESS", email, eventId: f.eventId, ttlMs: 3_600_000 });
  const result = await submitApplication(
    f.slug,
    access,
    {
      fullName: `Öğrenci ${n}`,
      studentNumber: overrides.studentNumber ?? String(100000000 + (seq++ % 899999999)),
      phone: "0532 123 45 67",
      facultyId: f.facultyId,
      departmentId: f.departmentId,
      classYear: String(overrides.classYear ?? 2),
      gpa: "3,10",
      category: overrides.category ?? "PROGRAMMER",
      extra: {},
    },
    overrides.transcript ?? pdfFile(),
    `10.0.${seq % 250}.${seq % 200}`,
  );
  return { ...result, email, access };
}
