/**
 * Örnek (sentetik) veri. Gerçek öğrenci verisi KULLANILMAZ.
 * Tekrar çalıştırılabilir (idempotent): mevcut kayıtlar atlanır/güncellenir.
 *
 * Çalıştırma: npm run db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type EventPhaseType, type EventStatus, type EventRole } from "../src/generated/prisma/client";
import { hashPassword } from "../src/server/auth/password";
import { DEFAULT_CRITERIA, DEFAULT_FIELD_CONFIGS, DEFAULT_THEME } from "../src/server/modules/events/events.defaults";
import { DEFAULT_EVENT_SETTINGS } from "../src/server/modules/events/event-settings";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const FACULTIES: Record<string, string[]> = {
  "Mühendislik Fakültesi": [
    "Bilgisayar Mühendisliği",
    "Elektrik-Elektronik Mühendisliği",
    "Endüstri Mühendisliği",
    "Makine Mühendisliği",
  ],
  "Fen-Edebiyat Fakültesi": ["Matematik", "Fizik", "Türk Dili ve Edebiyatı"],
  "Mimarlık Fakültesi": ["Mimarlık", "İç Mimarlık"],
  "Necatibey Eğitim Fakültesi": ["Bilgisayar ve Öğretim Teknolojileri Eğitimi", "Görsel Sanatlar Eğitimi"],
  "İktisadi ve İdari Bilimler Fakültesi": ["İşletme", "Yönetim Bilişim Sistemleri"],
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} tanımlı değil (.env dosyasına bakın).`);
  return value;
}

async function seedReferenceData() {
  for (const [facultyName, departments] of Object.entries(FACULTIES)) {
    const faculty = await db.faculty.upsert({ where: { name: facultyName }, create: { name: facultyName }, update: {} });
    for (const name of departments) {
      await db.department.upsert({
        where: { facultyId_name: { facultyId: faculty.id, name } },
        create: { facultyId: faculty.id, name },
        update: {},
      });
    }
  }
}

async function seedUsers() {
  const password = requireEnv("SEED_ADMIN_PASSWORD");
  const passwordHash = await hashPassword(password);
  const now = new Date();

  const accounts = [
    { email: requireEnv("SEED_ADMIN_EMAIL").toLowerCase(), fullName: "Sistem Yöneticisi", isSystemAdmin: true },
    { email: "organizator@demo.balikesir.edu.tr", fullName: "Demo Organizatör", isSystemAdmin: false },
    { email: "egitmen@demo.balikesir.edu.tr", fullName: "Demo Eğitmen", isSystemAdmin: false },
    { email: "yardimci@demo.balikesir.edu.tr", fullName: "Demo Yardımcı Eğitmen", isSystemAdmin: false },
    { email: "juri@demo.balikesir.edu.tr", fullName: "Demo Jüri", isSystemAdmin: false },
  ];

  const users: Record<string, string> = {};
  for (const account of accounts) {
    const user = await db.user.upsert({
      where: { email: account.email },
      create: { ...account, passwordHash, emailVerifiedAt: now },
      update: { fullName: account.fullName, isSystemAdmin: account.isSystemAdmin },
    });
    users[account.email] = user.id;
  }
  return users;
}

interface DemoEvent {
  slug: string;
  name: string;
  year: number;
  status: EventStatus;
  description: string;
  primaryColor: string;
  phases: Array<{ type: EventPhaseType; startsAt: string; endsAt: string }>;
}

const DEMO_EVENTS: DemoEvent[] = [
  {
    slug: "baun-game-jam-2024",
    name: "BAÜN Game Jam 2024",
    year: 2024,
    status: "ARCHIVED",
    description: "İlk oyun geliştirme kampımız: iki haftalık eğitim ve 48 saatlik Game Jam. Tamamlandı ve arşivlendi.",
    primaryColor: "#7C3AED",
    phases: [
      { type: "APPLICATION", startsAt: "2024-02-01", endsAt: "2024-02-20" },
      { type: "TRAINING", startsAt: "2024-03-01", endsAt: "2024-03-14" },
      { type: "COMPETITION", startsAt: "2024-03-16", endsAt: "2024-03-18" },
      { type: "RESULTS", startsAt: "2024-03-20", endsAt: "2024-03-20" },
    ],
  },
  {
    slug: "baun-game-jam-2026-guz",
    name: "BAÜN Game Jam 2026 Güz",
    year: 2026,
    status: "PUBLISHED",
    description: "Eğitim kampı devam ediyor. Unity, Godot ve oyun tasarımı oturumları; ardından Game Jam.",
    primaryColor: "#DC2626",
    phases: [
      { type: "APPLICATION", startsAt: "2026-10-01", endsAt: "2026-10-20" },
      { type: "TRAINING", startsAt: "2026-11-25", endsAt: "2026-12-20" },
      { type: "COMPETITION", startsAt: "2026-12-26", endsAt: "2026-12-28" },
      { type: "RESULTS", startsAt: "2027-01-05", endsAt: "2027-01-05" },
    ],
  },
  {
    slug: "baun-game-jam-2027-bahar",
    name: "BAÜN Game Jam 2027 Bahar",
    year: 2027,
    status: "PUBLISHED",
    description: "Başvurular açık! Programcı ve tasarımcı kategorilerinde BAÜN öğrencileri başvurabilir.",
    primaryColor: "#0F766E",
    phases: [
      { type: "APPLICATION", startsAt: "2026-12-01", endsAt: "2027-01-15" },
      { type: "TRAINING", startsAt: "2027-02-01", endsAt: "2027-02-20" },
      { type: "COMPETITION", startsAt: "2027-02-26", endsAt: "2027-02-28" },
      { type: "RESULTS", startsAt: "2027-03-05", endsAt: "2027-03-05" },
    ],
  },
];

async function seedEvents(users: Record<string, string>) {
  const adminId = users[requireEnv("SEED_ADMIN_EMAIL").toLowerCase()]!;
  const roleAssignments: Array<[string, EventRole]> = [
    ["organizator@demo.balikesir.edu.tr", "ORGANIZER"],
    ["egitmen@demo.balikesir.edu.tr", "INSTRUCTOR"],
    ["yardimci@demo.balikesir.edu.tr", "ASSISTANT_INSTRUCTOR"],
    ["juri@demo.balikesir.edu.tr", "JURY"],
  ];

  for (const demo of DEMO_EVENTS) {
    if (await db.event.findUnique({ where: { slug: demo.slug } })) {
      console.log(`  • ${demo.slug} zaten var, atlandı`);
      continue;
    }

    await db.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          slug: demo.slug,
          name: demo.name,
          year: demo.year,
          description: demo.description,
          location: "Balıkesir Üniversitesi Çağış Yerleşkesi, Mühendislik Fakültesi",
          contactEmail: "gamejam@demo.balikesir.edu.tr",
          rules: "Takımlar programcı ve tasarımcılardan oluşur. Tüm içerik etkinlik süresince üretilmelidir.",
          status: demo.status,
          settings: DEFAULT_EVENT_SETTINGS,
          createdById: adminId,
          publishedAt: demo.status !== "DRAFT" ? new Date(demo.phases[0]!.startsAt) : null,
          archivedAt: demo.status === "ARCHIVED" ? new Date(demo.phases[3]!.endsAt) : null,
          quotas: {
            create: [
              { category: "PROGRAMMER", seats: 16, waitlistSize: 8 },
              { category: "DESIGNER", seats: 8, waitlistSize: 4 },
            ],
          },
          phases: {
            create: demo.phases.map((p) => ({
              type: p.type,
              startsAt: new Date(`${p.startsAt}T09:00:00+03:00`),
              endsAt: new Date(`${p.endsAt}T18:00:00+03:00`),
            })),
          },
          fieldConfigs: { create: DEFAULT_FIELD_CONFIGS.map((f) => ({ ...f })) },
          criteria: { create: DEFAULT_CRITERIA.map((c) => ({ ...c })) },
          faqs: {
            create: [
              { order: 1, question: "Kimler başvurabilir?", answer: "Balıkesir Üniversitesi'nin kayıtlı tüm öğrencileri." },
              { order: 2, question: "Ücretli mi?", answer: "Hayır, etkinlik tamamen ücretsizdir." },
            ],
          },
          members: {
            create: roleAssignments.map(([email, role]) => ({ userId: users[email]!, role, assignedById: adminId })),
          },
        },
      });

      const theme = await tx.eventTheme.create({
        data: {
          eventId: event.id,
          version: 1,
          createdById: adminId,
          ...DEFAULT_THEME,
          layout: { sections: [...DEFAULT_THEME.layout.sections] },
          primaryColor: demo.primaryColor,
        },
      });
      await tx.event.update({ where: { id: event.id }, data: { activeThemeId: theme.id } });
    });
    console.log(`  • ${demo.slug} oluşturuldu (${demo.status})`);
  }
}

async function main() {
  console.log("Referans veriler…");
  await seedReferenceData();
  console.log("Demo kullanıcılar…");
  const users = await seedUsers();
  console.log("Örnek etkinlikler…");
  await seedEvents(users);
  console.log("Tamamlandı.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
