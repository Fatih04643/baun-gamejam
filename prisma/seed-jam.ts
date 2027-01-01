/**
 * Faz 4 örnek verisi (sentetik): Game Jam, takımlar, yaratıcı girdiler, oyunlar, jüri ve sonuçlar.
 *  - 2026 Güz: takımlar kurulmuş, tema GİZLİ (yarışma sabahı 09:00'da açıklanır; tarihler kurulum gününe göre), jüri kriterleri hazır.
 *  - 2024 (arşiv): tamamlanmış Game Jam — yayınlanmış, tarayıcıda oynanabilir HTML5 oyunlar ve açıklanmış sonuçlar.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "../src/generated/prisma/client";
import { demoAt, demoDay } from "./demo-dates";
import { DEMO_GAMES, demoGameBySlug } from "./demo-games";

const at = (iso: string) => new Date(`${iso}+03:00`);

const CRITERIA = [
  { key: "eglence", name: "Eğlence ve oynanış", description: "Oyun oynaması keyifli mi?", minScore: 1, maxScore: 10, weight: 30 },
  { key: "tema", name: "Temaya uygunluk", description: "Tema ve yaratıcı girdiler ne kadar iyi yorumlanmış?", minScore: 1, maxScore: 10, weight: 30 },
  { key: "gorsel", name: "Görsel ve ses", description: "Sanat yönetimi, ses ve bütünlük.", minScore: 1, maxScore: 10, weight: 20 },
  { key: "teknik", name: "Teknik uygulama", description: "Kararlılık, performans ve cila.", minScore: 1, maxScore: 10, weight: 20 },
];

async function putFile(data: Buffer, prefix: string) {
  const key = `${prefix}/${randomUUID()}`;
  const full = path.resolve(process.env.STORAGE_DIR ?? "./storage", key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return { key, size: data.length, sha256: createHash("sha256").update(data).digest("hex") };
}

async function participant(db: PrismaClient, eventId: string, adminId: string, passwordHash: string, email: string, fullName: string, category: "PROGRAMMER" | "DESIGNER") {
  const user = await db.user.upsert({ where: { email }, create: { email, fullName, passwordHash, emailVerifiedAt: new Date() }, update: {} });
  await db.eventMember.upsert({
    where: { eventId_userId_role: { eventId, userId: user.id, role: "PARTICIPANT" } },
    create: { eventId, userId: user.id, role: "PARTICIPANT", category, assignedById: adminId },
    update: {},
  });
  return { id: user.id, fullName, category };
}

async function seedCurrent(db: PrismaClient, users: Record<string, string>, adminId: string) {
  const event = await db.event.findUnique({ where: { slug: "baun-game-jam-2026-guz" } });
  if (!event || (await db.gameJam.findUnique({ where: { eventId: event.id } }))) return console.log("  • 2026 Güz Game Jam verisi zaten var veya etkinlik yok, atlandı");
  const members = await db.eventMember.findMany({ where: { eventId: event.id, role: "PARTICIPANT", isActive: true }, include: { user: true }, orderBy: { user: { email: "asc" } } });
  if (members.length < 5) return console.log("  • 2026 Güz katılımcıları eksik, Game Jam verisi atlandı");

  const ideas = [
    { c: ["yerçekimi", "yalnızlık"], k: ["#1E3A8A", "#F59E0B"], s: "Her düştüğünde biraz daha hafifler." },
    { c: ["zaman", "fener"], k: ["#0F766E", "#FDE68A"], s: "Karanlıkta yalnızca geçmişini görebilirsin." },
    { c: ["kedi", "deniz"], k: ["#0EA5E9", "#F97316"], s: "Dalgalar her gece bir şey geri getirir." },
    { c: ["robot", "bahçe"], k: ["#16A34A", "#A855F7"], s: "Son çiçek suyu hatırlamıyor." },
    { c: ["ayna", "rüzgar"], k: ["#DC2626", "#E5E7EB"], s: "Yansıman senden bir adım önde." },
  ];
  await db.creativeInput.createMany({
    data: members.flatMap((m, i) => {
      const idea = ideas[i % ideas.length]!;
      return [
        ...idea.c.map((value, slot) => ({ eventId: event.id, userId: m.userId, kind: "CONCEPT" as const, slot, value })),
        ...idea.k.map((value, slot) => ({ eventId: event.id, userId: m.userId, kind: "COLOR" as const, slot, value })),
        { eventId: event.id, userId: m.userId, kind: "SENTENCE" as const, slot: 0, value: idea.s },
      ];
    }),
  });

  const jam = await db.gameJam.create({
    data: {
      eventId: event.id,
      rules: `• Takımlar ${demoDay("2027-01-03T10:00:00")} 10:00 – ${demoDay("2027-01-05T10:00:00")} 10:00 arasında oyun geliştirir.\n• Tüm içerik etkinlik süresince üretilmelidir; hazır varlıklar lisansıyla belirtilmelidir.\n• Oyun HTML5 (tarayıcıda oynanabilir) veya indirilebilir olarak teslim edilir.\n• Son tarihten sonra yapılan değişiklikler değerlendirilmez.`,
      themeRevealAt: demoAt("2027-01-03T09:00:00"),
      startsAt: demoAt("2027-01-03T10:00:00"),
      endsAt: demoAt("2027-01-05T10:00:00"),
      votingStartsAt: demoAt("2027-01-05T12:00:00"),
      votingEndsAt: demoAt("2027-01-10T23:59:00"),
      resultsPublishAt: demoAt("2027-01-12T14:00:00"),
      theme: { create: { title: "Yankı", description: "Bir eylemin sonucu geri döner — ses, zaman veya karar olarak." } },
    },
  });

  // Takımlar: 2 takım, takım başına 1 programcı + 1 tasarımcı, fazlalar dağıtılır.
  const config = { teamCount: 2, programmersPerTeam: 1, designersPerTeam: 1, distributeExtras: true };
  const byEmail = (n: number) => members.find((m) => m.user.email === `katilimci${n}@ogr.demo.balikesir.edu.tr`)!;
  const plan = [
    { name: "Piksel Korsanları", profile: "Retro platform oyunlarına bayılan bir ekip.", people: [byEmail(1), byEmail(2), byEmail(3)], roles: ["Oynanış programcısı", "Araç ve UI", "Sanat yönetimi"] },
    { name: "Gece Kuşları", profile: "Atmosferik bulmaca oyunları yapıyoruz.", people: [byEmail(4), byEmail(5)], roles: ["Programcı", "Seviye ve ses tasarımı"] },
  ];
  const formation = await db.teamFormation.create({
    data: {
      eventId: event.id,
      status: "APPLIED",
      seed: "demo-tohum-2026",
      config,
      appliedAt: demoAt("2026-12-09T10:00:00"),
      createdById: users["organizator@demo.balikesir.edu.tr"]!,
      proposal: {
        teams: plan.map((t, i) => ({ number: i + 1, members: t.people.map((p) => ({ userId: p.userId, category: p.category, fullName: p.user.fullName })) })),
        participantIds: members.map((m) => m.userId).sort(),
        warnings: ["1 fazla programcı takımlara dağıtıldı."],
      },
    },
  });
  for (const [i, t] of plan.entries()) {
    const team = await db.team.create({
      data: { eventId: event.id, formationId: formation.id, number: i + 1, name: t.name, profile: t.profile, repoUrl: i === 0 ? "https://github.com/ornek/piksel-korsanlari" : null },
    });
    await db.teamMember.createMany({ data: t.people.map((p, j) => ({ teamId: team.id, eventId: event.id, userId: p.userId, category: p.category!, roleTitle: t.roles[j] })) });
    await db.teamTask.createMany({
      data: [
        { teamId: team.id, title: "Oyun fikrini netleştir", status: "DONE", createdById: t.people[0]!.userId },
        { teamId: team.id, title: "Karakter hareketi", status: "IN_PROGRESS", assigneeId: t.people[0]!.userId, createdById: t.people[0]!.userId },
        { teamId: team.id, title: "Ana menü ve ses", status: "TODO", createdById: t.people[0]!.userId },
      ],
    });
    await db.devlogEntry.create({ data: { teamId: team.id, authorId: t.people[0]!.userId, title: "Hazırlık", body: "Eğitimlerde öğrendiklerimizle küçük bir prototip denedik; git iş akışımızı kurduk." } });
  }
  const firstTeam = await db.team.findFirstOrThrow({ where: { eventId: event.id, number: 1 } });
  const request = await db.supportRequest.create({
    data: { eventId: event.id, teamId: firstTeam.id, createdById: byEmail(1).userId, title: "Godot dışa aktarma", body: "HTML5 dışa aktarımında ses çalmıyor, ne yapmalıyız?", status: "IN_PROGRESS", assignedToId: users["egitmen@demo.balikesir.edu.tr"]! },
  });
  await db.supportMessage.create({ data: { requestId: request.id, authorId: users["egitmen@demo.balikesir.edu.tr"]!, body: "Tarayıcılar ses için kullanıcı etkileşimi ister; ilk tıklamada AudioServer'ı başlatın." } });

  await db.juryCriterion.createMany({ data: CRITERIA.map((c, order) => ({ ...c, eventId: event.id, order })) });
  const tema = await db.juryCriterion.findFirstOrThrow({ where: { eventId: event.id, key: "tema" } });
  await db.awardCategory.createMany({
    data: [
      { eventId: event.id, name: "Genel sıralama", kind: "OVERALL", winners: 3, order: 0 },
      { eventId: event.id, name: "En iyi tema yorumu", kind: "CRITERION", criterionId: tema.id, winners: 1, order: 1 },
      { eventId: event.id, name: "Halkın favorisi", kind: "PUBLIC_FAVORITE", winners: 1, order: 2 },
    ],
  });
  void jam;
  void adminId;
  console.log("  • 2026 Güz: Game Jam takvimi (tema gizli), 2 takım, yaratıcı girdiler ve jüri kriterleri oluşturuldu");
}

async function seedArchive(db: PrismaClient, users: Record<string, string>, adminId: string, passwordHash: string) {
  const event = await db.event.findUnique({ where: { slug: "baun-game-jam-2024" } });
  if (!event || (await db.gameJam.findUnique({ where: { eventId: event.id } }))) return console.log("  • 2024 arşiv Game Jam verisi zaten var veya etkinlik yok, atlandı");

  const p = (n: number, name: string, cat: "PROGRAMMER" | "DESIGNER") => participant(db, event.id, adminId, passwordHash, `arsiv${n}@ogr.demo.balikesir.edu.tr`, name, cat);
  const people = [
    await p(1, "Burak Öztürk", "PROGRAMMER"), await p(2, "Selin Aydın", "DESIGNER"), await p(3, "Emre Koç", "PROGRAMMER"),
    await p(4, "Deniz Çelik", "DESIGNER"), await p(5, "Kaan Polat", "PROGRAMMER"), await p(6, "İrem Kurt", "DESIGNER"),
  ];
  const jam = await db.gameJam.create({
    data: {
      eventId: event.id,
      rules: "48 saatlik Game Jam. Oyunlar HTML5 olarak teslim edildi.",
      themeRevealAt: at("2024-03-16T09:00:00"),
      startsAt: at("2024-03-16T10:00:00"),
      endsAt: at("2024-03-18T10:00:00"),
      themeAnnouncedAt: at("2024-03-16T09:00:00"),
      votingStartsAt: at("2024-03-18T12:00:00"),
      votingEndsAt: at("2024-03-19T23:00:00"),
      resultsPublishAt: at("2024-03-20T14:00:00"),
      resultsPublishedAt: at("2024-03-20T14:00:00"),
      theme: { create: { title: "Denge", description: "İki zıt güç arasında kalmak." } },
    },
  });
  await db.juryCriterion.createMany({ data: CRITERIA.map((c, order) => ({ ...c, eventId: event.id, order })) });
  const criteria = await db.juryCriterion.findMany({ where: { eventId: event.id }, orderBy: { order: "asc" } });
  const tema = criteria.find((c) => c.key === "tema")!;
  const [overall, temaAward, favorite] = await Promise.all([
    db.awardCategory.create({ data: { eventId: event.id, name: "Genel sıralama", kind: "OVERALL", winners: 3, order: 0 } }),
    db.awardCategory.create({ data: { eventId: event.id, name: "En iyi tema yorumu", kind: "CRITERION", criterionId: tema.id, winners: 1, order: 1 } }),
    db.awardCategory.create({ data: { eventId: event.id, name: "Halkın favorisi", kind: "PUBLIC_FAVORITE", winners: 1, order: 2 } }),
  ]);

  const formation = await db.teamFormation.create({
    data: { eventId: event.id, status: "APPLIED", seed: "arsiv-2024", config: { teamCount: 3, programmersPerTeam: 1, designersPerTeam: 1, distributeExtras: true }, proposal: { teams: [], participantIds: [], warnings: [] }, appliedAt: at("2024-03-15T10:00:00"), createdById: users["organizator@demo.balikesir.edu.tr"]! },
  });
  const games = [
    { team: "Terazi Stüdyo", title: "İp Cambazı", genre: "Beceri", scores: [[9, 9, 8, 8], [8, 9, 8, 7]], votes: 14, people: [people[0]!, people[1]!] },
    { team: "Gölge Ekibi", title: "Gün ve Gece", genre: "Bulmaca", scores: [[8, 7, 9, 8], [7, 8, 9, 8]], votes: 21, people: [people[2]!, people[3]!] },
    { team: "Pusula", title: "Ters Rüzgar", genre: "Aksiyon", scores: [[7, 6, 7, 8], [6, 7, 6, 7]], votes: 9, people: [people[4]!, people[5]!] },
  ];
  const juryId = users["juri@demo.balikesir.edu.tr"]!;
  const jury2 = await db.user.upsert({ where: { email: "juri2@demo.balikesir.edu.tr" }, create: { email: "juri2@demo.balikesir.edu.tr", fullName: "Demo Jüri 2", passwordHash, emailVerifiedAt: new Date() }, update: {} });
  await db.eventMember.upsert({ where: { eventId_userId_role: { eventId: event.id, userId: jury2.id, role: "JURY" } }, create: { eventId: event.id, userId: jury2.id, role: "JURY", assignedById: adminId }, update: {} });

  const computed: Array<{ gameId: string; final: number; tema: number; votes: number }> = [];
  for (const [i, g] of games.entries()) {
    const team = await db.team.create({ data: { eventId: event.id, formationId: formation.id, number: i + 1, name: g.team, profile: `${g.team} — BAÜN Game Jam 2024 takımı.` } });
    await db.teamMember.createMany({ data: g.people.map((m) => ({ teamId: team.id, eventId: event.id, userId: m.id, category: m.category, joinedAt: at("2024-03-15T10:00:00") })) });
    const slug = `${g.title.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/ü/g, "u").replace(/ç/g, "c").replace(/\s+/g, "-")}-2024`;
    const demo = demoGameBySlug(slug)!;
    const game = await db.game.create({
      data: {
        eventId: event.id, teamId: team.id, slug, title: g.title, genre: g.genre, engine: "HTML5 Canvas", technologies: ["JavaScript", "Canvas API"],
        description: demo.description,
        instructions: demo.instructions,
        publishedAt: at("2024-03-20T14:00:00"), publishedById: users["organizator@demo.balikesir.edu.tr"]!,
        credits: { create: g.people.map((m) => ({ userId: m.id, role: m.category === "PROGRAMMER" ? "Programlama" : "Sanat ve ses" })) },
      },
    });
    const version = await db.gameVersion.create({ data: { gameId: game.id, number: 1, notes: "Jam sürümü", isHtml5: true, createdById: g.people[0]!.id, createdAt: at("2024-03-18T09:30:00") } });
    for (const f of demo.files) {
      const stored = await putFile(f.data, "game-build");
      await db.gameBuildFile.create({ data: { versionId: version.id, path: f.path, storageKey: stored.key, mimeType: f.mime, sizeBytes: stored.size } });
    }
    await db.game.update({ where: { id: game.id }, data: { finalVersionId: version.id, finalizedAt: at("2024-03-18T09:40:00") } });

    const finals: number[] = [];
    for (const [j, jid] of [juryId, jury2.id].entries()) {
      const s = g.scores[j]!;
      await db.juryEvaluation.create({
        data: {
          eventId: event.id, gameId: game.id, juryId: jid, versionId: version.id, status: "SUBMITTED", submittedAt: at("2024-03-19T16:00:00"),
          feedback: "Temayı net yorumlamışsınız; kontrol hissi iyi. Biraz daha ses geri bildirimi oyunu güçlendirir.",
          scores: { create: criteria.map((c, k) => ({ criterionId: c.id, score: s[k]! })) },
        },
      });
      finals.push(criteria.reduce((a, c, k) => a + c.weight * ((s[k]! - c.minScore) / (c.maxScore - c.minScore)), 0));
    }
    const temaAvg = g.scores.reduce((a, s) => a + ((s[1]! - 1) / 9) * 100, 0) / g.scores.length;
    computed.push({ gameId: game.id, final: finals.reduce((a, b) => a + b, 0) / finals.length, tema: temaAvg, votes: g.votes });
    for (let v = 0; v < g.votes; v++) {
      await db.publicVote.create({ data: { eventId: event.id, gameId: game.id, emailHash: createHash("sha256").update(`demo-${i}-${v}`).digest("hex"), confirmedAt: at("2024-03-19T12:00:00"), expiresAt: at("2024-03-19T12:30:00") } });
    }
  }
  const freeze = async (categoryId: string, key: (c: (typeof computed)[number]) => number) => {
    const sorted = [...computed].sort((a, b) => key(b) - key(a));
    await db.awardResult.createMany({ data: sorted.map((c, i) => ({ categoryId, gameId: c.gameId, rank: i + 1, score: key(c).toFixed(3) })) });
  };
  await freeze(overall.id, (c) => c.final);
  await freeze(temaAward.id, (c) => c.tema);
  await freeze(favorite.id, (c) => c.votes);
  void jam;
  console.log("  • 2024 arşiv: 3 yayınlanmış HTML5 oyun, jüri değerlendirmeleri, halk oyları ve açıklanmış sonuçlar oluşturuldu");
}

/**
 * Daha önce seed edilmiş veritabanlarında örnek oyunların dosyalarını ve açıklamalarını güncel sürüme getirir
 * (ilk sürümlerde üç oyun aynı şablondan üretiliyordu). Aynı sürüm kaydı korunur; jüri puanları etkilenmez.
 */
async function refreshDemoGames(db: PrismaClient) {
  let updated = 0;
  for (const demo of DEMO_GAMES) {
    const game = await db.game.findUnique({ where: { slug: demo.slug }, select: { id: true, finalVersionId: true } });
    if (!game?.finalVersionId) continue;
    const files = await db.gameBuildFile.findMany({ where: { versionId: game.finalVersionId } });
    const current = files.find((f) => f.path === "game.js");
    const wanted = demo.files.find((f) => f.path === "game.js")!.data;
    const existing = current ? await readFile(path.resolve(process.env.STORAGE_DIR ?? "./storage", current.storageKey)).catch(() => null) : null;
    if (existing && existing.equals(wanted)) continue;

    for (const f of files) await unlink(path.resolve(process.env.STORAGE_DIR ?? "./storage", f.storageKey)).catch(() => undefined);
    await db.gameBuildFile.deleteMany({ where: { versionId: game.finalVersionId } });
    for (const f of demo.files) {
      const stored = await putFile(f.data, "game-build");
      await db.gameBuildFile.create({ data: { versionId: game.finalVersionId, path: f.path, storageKey: stored.key, mimeType: f.mime, sizeBytes: stored.size } });
    }
    await db.game.update({ where: { id: game.id }, data: { description: demo.description, instructions: demo.instructions } });
    updated++;
  }
  if (updated) console.log(`  • 2024 arşiv: ${updated} örnek oyunun dosyaları güncellendi`);
}

export async function seedGameJam(db: PrismaClient, users: Record<string, string>, adminId: string, passwordHash: string) {
  await seedCurrent(db, users, adminId);
  await seedArchive(db, users, adminId, passwordHash);
  await refreshDemoGames(db);
}
