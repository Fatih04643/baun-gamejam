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
import { ANCHOR, demoAt, reuseDemoCalendar } from "./demo-dates";
import { seedGameJam } from "./seed-jam";
import { seedFaz5 } from "./seed-faz5";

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
  /** true ise tarihler kurulum gününe göre kaydırılır (demo-dates.ts). */
  relativeDates: boolean;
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
    relativeDates: false,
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
    description: "Unity, Godot ve oyun tasarımı eğitimlerinden oluşan kamp ve ardından 48 saatlik Game Jam.",
    primaryColor: "#DC2626",
    relativeDates: true,
    phases: [
      { type: "APPLICATION", startsAt: "2026-10-01", endsAt: "2026-10-20" },
      { type: "TRAINING", startsAt: ANCHOR.trainingStart, endsAt: "2026-12-31" },
      { type: "COMPETITION", startsAt: "2027-01-03", endsAt: "2027-01-05" },
      { type: "RESULTS", startsAt: "2027-01-12", endsAt: "2027-01-12" },
    ],
  },
  {
    slug: "baun-game-jam-2027-bahar",
    name: "BAÜN Game Jam 2027 Bahar",
    year: 2027,
    status: "PUBLISHED",
    description: "Programcı ve tasarımcı kategorilerinde tüm BAÜN öğrencilerine açık eğitim kampı ve Game Jam.",
    primaryColor: "#0F766E",
    relativeDates: true,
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

    const at = demo.relativeDates ? demoAt : (iso: string) => new Date(`${iso}+03:00`);
    const phases = demo.phases.map((p) => ({ type: p.type, startsAt: at(`${p.startsAt}T09:00:00`), endsAt: at(`${p.endsAt}T18:00:00`) }));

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
          publishedAt: demo.status !== "DRAFT" ? phases[0]!.startsAt : null,
          archivedAt: demo.status === "ARCHIVED" ? phases[3]!.endsAt : null,
          quotas: {
            create: [
              { category: "PROGRAMMER", seats: 16, waitlistSize: 8 },
              { category: "DESIGNER", seats: 8, waitlistSize: 4 },
            ],
          },
          phases: {
            create: phases,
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

/**
 * 2026 Güz (eğitim aşamasında) için örnek eğitim programı, yoklama, materyal ve ücret verisi.
 * Bugünün eğitimi çalıştırma anına göre oluşturulur ki QR yoklama demo edilebilsin.
 */
async function seedTraining(users: Record<string, string>) {
  const event = await db.event.findUnique({ where: { slug: "baun-game-jam-2026-guz" } });
  if (!event) return;
  if (await db.trainingSession.count({ where: { eventId: event.id } })) {
    console.log("  • eğitim verisi zaten var, atlandı");
    return;
  }
  const adminId = users[requireEnv("SEED_ADMIN_EMAIL").toLowerCase()]!;
  const instructorId = users["egitmen@demo.balikesir.edu.tr"]!;
  const assistantId = users["yardimci@demo.balikesir.edu.tr"]!;
  const passwordHash = await hashPassword(requireEnv("SEED_ADMIN_PASSWORD"));

  const participants: Array<{ email: string; fullName: string; category: "PROGRAMMER" | "DESIGNER" }> = [
    { email: "katilimci1@ogr.demo.balikesir.edu.tr", fullName: "Ayşe Demir", category: "PROGRAMMER" },
    { email: "katilimci2@ogr.demo.balikesir.edu.tr", fullName: "Mehmet Kaya", category: "PROGRAMMER" },
    { email: "katilimci3@ogr.demo.balikesir.edu.tr", fullName: "Zeynep Şahin", category: "DESIGNER" },
    { email: "katilimci4@ogr.demo.balikesir.edu.tr", fullName: "Can Yıldız", category: "PROGRAMMER" },
    { email: "katilimci5@ogr.demo.balikesir.edu.tr", fullName: "Elif Arslan", category: "DESIGNER" },
  ];
  const participantIds: string[] = [];
  for (const p of participants) {
    const user = await db.user.upsert({
      where: { email: p.email },
      create: { email: p.email, fullName: p.fullName, passwordHash, emailVerifiedAt: new Date() },
      update: {},
    });
    participantIds.push(user.id);
    await db.eventMember.upsert({
      where: { eventId_userId_role: { eventId: event.id, userId: user.id, role: "PARTICIPANT" } },
      create: { eventId: event.id, userId: user.id, role: "PARTICIPANT", category: p.category, assignedById: adminId },
      update: {},
    });
  }

  const at = (day: string, hm: string) => demoAt(`${day}T${hm}:00`);
  const now = new Date();
  const todayStart = new Date(Math.floor((now.getTime() - 30 * 60_000) / 60_000) * 60_000);
  const plan = [
    { title: "Unity'ye giriş", start: at("2026-12-01", "10:00"), end: at("2026-12-01", "12:00"), location: "MF-B201", desc: "Editör, sahne, prefab ve temel bileşenler." },
    { title: "C# ile oyun mantığı", start: at("2026-12-02", "10:00"), end: at("2026-12-02", "13:00"), location: "MF-B201", desc: "MonoBehaviour yaşam döngüsü, girdi ve fizik." },
    { title: "Oyun tasarımı temelleri", start: at("2026-12-03", "14:00"), end: at("2026-12-03", "16:00"), location: "MF-Konferans", desc: "Oyun döngüsü, mekanik ve geri bildirim." },
    { title: "2D sanat ve animasyon", start: at("2026-12-08", "10:00"), end: at("2026-12-08", "12:30"), location: "GSF-Atölye 2", desc: "Sprite, tilemap ve animasyon durum makinesi." },
    { title: "Godot hızlı başlangıç", start: todayStart, end: new Date(todayStart.getTime() + 2 * 3600_000), location: "MF-B201", desc: "Bugünün eğitimi: QR yoklama demosu için." },
    { title: "Ses ve müzik", start: at("2026-12-17", "10:00"), end: at("2026-12-17", "12:00"), location: "MF-B105", desc: "Ses efektleri, müzik döngüleri, ses karıştırma." },
    { title: "Game Jam hazırlık ve takım çalışması", start: at("2026-12-28", "14:00"), end: at("2026-12-28", "16:00"), location: "MF-Konferans", desc: "Kapsam yönetimi, git ile takım çalışması." },
  ];

  const sessions = await Promise.all(
    plan.map((s, i) =>
      db.trainingSession.create({
        data: {
          eventId: event.id,
          title: s.title,
          description: s.desc,
          location: s.location,
          startsAt: s.start,
          endsAt: s.end,
          plannedMinutes: Math.round((s.end.getTime() - s.start.getTime()) / 60_000),
          staff: {
            create: [
              { userId: instructorId, role: "INSTRUCTOR" as const },
              ...(i % 2 === 0 ? [{ userId: assistantId, role: "ASSISTANT" as const }] : []),
            ],
          },
        },
        include: { staff: true },
      }),
    ),
  );

  // Geçmiş 4 eğitimin yoklaması: Can (4) ve Elif (5) devam koşulunun altında kalır.
  const pattern: Array<Array<"PRESENT" | "LATE" | "EXCUSED" | "ABSENT" | null>> = [
    ["PRESENT", "PRESENT", "PRESENT", "ABSENT", "PRESENT"],
    ["PRESENT", "LATE", "PRESENT", "ABSENT", null],
    ["PRESENT", "PRESENT", "EXCUSED", "PRESENT", "ABSENT"],
    ["LATE", "PRESENT", "PRESENT", null, null],
  ];
  for (const [si, row] of pattern.entries()) {
    const session = sessions[si]!;
    for (const [pi, status] of row.entries()) {
      if (!status) continue;
      const record = await db.attendanceRecord.create({
        data: {
          sessionId: session.id,
          userId: participantIds[pi]!,
          status,
          method: status === "PRESENT" || status === "LATE" ? "QR" : "MANUAL",
          checkedInAt: status === "PRESENT" || status === "LATE" ? new Date(session.startsAt.getTime() + (status === "LATE" ? 20 : 3) * 60_000) : null,
          recordedById: status === "PRESENT" || status === "LATE" ? null : instructorId,
        },
      });
      await db.attendanceChange.create({ data: { recordId: record.id, actorId: record.recordedById ?? record.userId, toStatus: status, reason: record.method === "QR" ? "QR yoklama" : null } });
    }
  }

  await db.trainingMaterial.createMany({
    data: [
      { sessionId: sessions[0]!.id, authorId: instructorId, kind: "LINK", title: "Unity Learn — Essentials", url: "https://learn.unity.com/" },
      { sessionId: sessions[0]!.id, authorId: instructorId, kind: "NOTE", title: "Kurulum notu", body: "Unity Hub üzerinden 6000.x LTS sürümünü kurun; Android modülü gerekmez." },
      { sessionId: sessions[1]!.id, authorId: assistantId, kind: "LINK", title: "C# betik örnekleri (GitHub)", url: "https://github.com/" },
    ],
  });
  await db.trainingQuestion.create({
    data: {
      sessionId: sessions[0]!.id,
      authorId: participantIds[0]!,
      body: "Prefab ile sahnedeki nesne arasındaki fark tam olarak nedir?",
      answer: "Prefab bir şablondur; sahnedeki kopyalar ondan türetilir ve prefab değişince hepsi güncellenir.",
      answeredById: instructorId,
      answeredAt: at("2026-12-01", "15:00"),
    },
  });
  await db.trainingFeedback.createMany({
    data: [
      { sessionId: sessions[0]!.id, userId: participantIds[0]!, rating: 5, comment: "Çok verimliydi." },
      { sessionId: sessions[0]!.id, userId: participantIds[1]!, rating: 4, comment: null },
    ],
  });

  // Ücretler: eğitmen 750 ₺/sa, yardımcı 400 ₺/sa. İlk eğitim ödendi, ikincisi onaylı, üçüncüsü ödeme bekliyor.
  await db.feeRate.createMany({
    data: [
      { eventId: event.id, role: "INSTRUCTOR", hourlyRate: "750.00", createdById: adminId },
      { eventId: event.id, role: "ASSISTANT", hourlyRate: "400.00", createdById: adminId },
    ],
  });
  const payoutFor = async (si: number, userId: string, status: "PENDING" | "APPROVED" | "PAID") => {
    const session = sessions[si]!;
    const staff = session.staff.find((s) => s.userId === userId)!;
    const rate = staff.role === "INSTRUCTOR" ? 750 : 400;
    await db.payout.create({
      data: {
        eventId: event.id,
        staffId: staff.id,
        userId,
        minutes: session.plannedMinutes,
        hourlyRate: rate.toFixed(2),
        amount: ((session.plannedMinutes / 60) * rate).toFixed(2),
        status,
        approvedById: status === "PENDING" ? null : adminId,
        approvedAt: status === "PENDING" ? null : new Date(session.endsAt.getTime() + 86_400_000),
        paidAt: status === "PAID" ? new Date(session.endsAt.getTime() + 3 * 86_400_000) : null,
        paymentNote: status === "PAID" ? "Döner sermaye ödemesi, dekont 2026/118" : null,
      },
    });
  };
  await payoutFor(0, instructorId, "PAID");
  await payoutFor(0, assistantId, "PAID");
  await payoutFor(1, instructorId, "APPROVED");
  await payoutFor(2, instructorId, "PENDING");
  await db.trainingStaff.updateMany({ where: { sessionId: sessions[3]!.id, userId: instructorId }, data: { reportedMinutes: 140, reportedAt: new Date() } });
  console.log(`  • 2026 Güz: ${sessions.length} eğitim, ${participants.length} katılımcı, yoklama ve ücret verisi oluşturuldu`);
}

async function main() {
  console.log("Referans veriler…");
  await seedReferenceData();
  console.log("Demo kullanıcılar…");
  const users = await seedUsers();
  console.log("Örnek etkinlikler…");
  const existing = await db.eventPhase.findFirst({ where: { type: "TRAINING", event: { slug: ANCHOR.slug } }, select: { startsAt: true } });
  reuseDemoCalendar(existing?.startsAt);
  await seedEvents(users);
  console.log("Eğitim kampı verisi…");
  await seedTraining(users);
  console.log("Game Jam verisi…");
  await seedGameJam(db, users, users[requireEnv("SEED_ADMIN_EMAIL").toLowerCase()]!, await hashPassword(requireEnv("SEED_ADMIN_PASSWORD")));
  console.log("Duyuru, sponsor, bütçe, medya ve belge verisi…");
  await seedFaz5(db, users, users[requireEnv("SEED_ADMIN_EMAIL").toLowerCase()]!);
  console.log("Tamamlandı.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
