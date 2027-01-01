import { beforeEach, describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import type { NextRequest } from "next/server";
import type { Actor } from "@/server/auth/permissions";
import type { EventRole } from "@/generated/prisma/enums";
import { saveCreativeInputs, getTeamCreativeInputs } from "@/server/modules/jam/creative.service";
import { applyFormation, previewFormation, removeFromTeam } from "@/server/modules/jam/teams.service";
import { createTask, getTeamWorkspace } from "@/server/modules/jam/workspace.service";
import { announceThemes, getJamView, getPublicJam, saveJam } from "@/server/modules/jam/jam.service";
import { createGameVersion, finalizeVersion, saveGameInfo, setGamePublished, getPublicGame } from "@/server/modules/jam/games.service";
import { getMyEvaluation, publishResults, reopenEvaluation, saveAwardCategories, saveEvaluation, saveJuryCriteria, getPublicResults } from "@/server/modules/jam/jury.service";
import { confirmVote, requestVote } from "@/server/modules/jam/voting.service";
import { createPlayToken, extractHtml5Build, verifyPlayToken } from "@/server/modules/jam/build-archive";
import { GET as playRoute } from "@/app/oyun-calistir/[token]/[...path]/route";
import { createEventFixture, createUserActor, db, resetDb, type Fixture } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

const HOUR = 3_600_000;

async function member(f: Fixture, role: EventRole, category?: "PROGRAMMER" | "DESIGNER"): Promise<Actor> {
  const actor = await createUserActor([{ eventId: f.eventId, role, isActive: true }]);
  await db.eventMember.create({ data: { eventId: f.eventId, userId: actor.userId, role, category: category ?? null } });
  return actor;
}

/** Her istekte olduğu gibi rolleri veritabanından yeniden yükler (getActor ile aynı sorgu). */
async function freshActor(userId: string): Promise<Actor> {
  const roles = await db.eventMember.findMany({ where: { userId, isActive: true }, select: { eventId: true, role: true, isActive: true } });
  return { userId, isSystemAdmin: false, roles };
}

async function participants(f: Fixture, programmers: number, designers: number) {
  const p = await Promise.all(Array.from({ length: programmers }, () => member(f, "PARTICIPANT", "PROGRAMMER")));
  const d = await Promise.all(Array.from({ length: designers }, () => member(f, "PARTICIPANT", "DESIGNER")));
  return [...p, ...d];
}

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

async function scheduleJam(f: Fixture, opts: { revealIn?: number; startIn?: number; endIn?: number } = {}) {
  await saveJam(f.organizer, f.eventId, {
    rules: "48 saat, en fazla 4 kişilik takımlar.",
    themeTitle: "Gizli Tema: Yankı",
    themeDescription: "Sesin geri dönüşü",
    themeRevealAt: iso(opts.revealIn ?? 2 * HOUR),
    startsAt: iso(opts.startIn ?? 3 * HOUR),
    endsAt: iso(opts.endIn ?? 51 * HOUR),
  });
}

async function setJamTimes(eventId: string, data: { startsAt?: Date; endsAt?: Date; themeRevealAt?: Date; votingStartsAt?: Date | null; votingEndsAt?: Date | null }) {
  await db.gameJam.update({ where: { eventId }, data });
}

/** 2 takım (2P + 1D) kurar ve uygular. */
async function formTeams(f: Fixture) {
  const people = await participants(f, 4, 2);
  const preview = await previewFormation(f.organizer, f.eventId, { teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1, distributeExtras: true });
  await applyFormation(f.organizer, f.eventId, preview.id);
  const teams = await db.team.findMany({ where: { eventId: f.eventId, isActive: true }, include: { members: { where: { isActive: true } } }, orderBy: { number: "asc" } });
  const memberOf = (teamIndex: number) => people.find((p) => p.userId === teams[teamIndex]!.members[0]!.userId)!;
  return { people, teams, memberOf };
}

const zipFile = (files: Record<string, string>, name = "oyun.zip") => {
  const data = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  return new File([new Uint8Array(data)], name, { type: "application/zip" });
};

const html5 = () =>
  zipFile({
    "oyunum/index.html": "<!doctype html><title>Oyun</title><script src='game.js'></script>",
    "oyunum/game.js": "console.log('merhaba')",
    "oyunum/../kacak.js": "alert(1)",
    "oyunum/.env": "SECRET=1",
  });

describe("Kabul testi 10 — yetersiz tasarımcı", () => {
  it("tutarsız takım üretilmez, ön izleme kaydedilmez", async () => {
    const f = await createEventFixture();
    await participants(f, 6, 2);
    await expect(
      previewFormation(f.organizer, f.eventId, { teamCount: 3, programmersPerTeam: 2, designersPerTeam: 1, distributeExtras: true }),
    ).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringMatching(/Yetersiz tasarımcı/) });
    expect(await db.teamFormation.count({ where: { eventId: f.eventId } })).toBe(0);
    expect(await db.team.count({ where: { eventId: f.eventId } })).toBe(0);
  });

  it("yeterli olduğunda dengeli takımlar kurulur ve katılımcılara e-posta gider", async () => {
    const f = await createEventFixture();
    const { teams } = await formTeams(f);
    expect(teams).toHaveLength(2);
    for (const t of teams) {
      expect(t.members.filter((m) => m.category === "PROGRAMMER")).toHaveLength(2);
      expect(t.members.filter((m) => m.category === "DESIGNER")).toHaveLength(1);
    }
    expect(await db.emailOutbox.count({ where: { templateKey: "team.assigned" } })).toBe(6);
  });
});

describe("Yaratıcı girdi gizliliği (madde 09)", () => {
  it("takım kurulunca yalnızca aynı takım görür; girdiler kilitlenir", async () => {
    const f = await createEventFixture();
    const people = await participants(f, 4, 2);
    await saveCreativeInputs(people[0]!, f.eventId, { concepts: ["yerçekimi", "zaman"], colors: ["#ff0000", "#00ff00"], sentences: ["Her şey tersine döner."] });
    await expect(
      saveCreativeInputs(people[1]!, f.eventId, { concepts: ["a", "b"], colors: ["kırmızı", "#000000"], sentences: [""] }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    const preview = await previewFormation(f.organizer, f.eventId, { teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1, distributeExtras: true });
    await applyFormation(f.organizer, f.eventId, preview.id);
    const myTeam = await db.teamMember.findFirstOrThrow({ where: { userId: people[0]!.userId, isActive: true } });
    const mate = await db.teamMember.findFirstOrThrow({ where: { teamId: myTeam.teamId, isActive: true, userId: { not: people[0]!.userId } } });
    const outsider = await db.teamMember.findFirstOrThrow({ where: { eventId: f.eventId, isActive: true, teamId: { not: myTeam.teamId } } });

    const seen = await getTeamCreativeInputs(await freshActor(mate.userId), f.eventId, myTeam.teamId);
    expect(seen.map((s) => s.value)).toContain("#FF0000");
    await expect(getTeamCreativeInputs(await freshActor(outsider.userId), f.eventId, myTeam.teamId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      saveCreativeInputs(people[0]!, f.eventId, { concepts: ["x", "y"], colors: ["#111111", "#222222"], sentences: ["z"] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Kabul testi 11 — tema erken okunamaz", () => {
  it("açıklanma anından önce tema hiçbir katılımcı yanıtında yok; sonra görünür ve duyurulur", async () => {
    const f = await createEventFixture();
    const [p] = await participants(f, 1, 0);
    await scheduleJam(f);

    const early = await getJamView(p!, f.eventId);
    expect(early!.theme).toBeNull();
    expect(JSON.stringify(early)).not.toContain("Yankı");
    expect(JSON.stringify(await getPublicJam(f.eventId))).not.toContain("Yankı");
    expect(await announceThemes()).toBe(0);
    // Denetim kaydına da tema yazılmaz.
    expect(JSON.stringify(await db.auditLog.findMany({ where: { eventId: f.eventId } }))).not.toContain("Yankı");
    // Organizatör ön izleme amacıyla görür.
    expect((await getJamView(f.organizer, f.eventId))!.theme?.title).toBe("Gizli Tema: Yankı");

    await setJamTimes(f.eventId, { themeRevealAt: new Date(Date.now() - 1000) });
    expect((await getJamView(p!, f.eventId))!.theme?.title).toBe("Gizli Tema: Yankı");
    expect(await announceThemes()).toBe(1);
    expect(await announceThemes()).toBe(0); // bir kez duyurulur
    expect(await db.emailOutbox.count({ where: { templateKey: "jam.themeRevealed" } })).toBe(1);
  });

  it("etkinlik üyesi olmayan kullanıcı Game Jam görünümüne erişemez", async () => {
    const f = await createEventFixture();
    await scheduleJam(f, { revealIn: -HOUR, startIn: HOUR });
    const stranger = await createUserActor();
    await expect(getJamView(stranger, f.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Kabul testi 12 — ayrılan üyenin yetkileri", () => {
  it("etkinlikten ayrılan katılımcı takım alanına ve teslime erişemez", async () => {
    const f = await createEventFixture();
    await scheduleJam(f, { revealIn: -2 * HOUR, startIn: 2 * HOUR });
    const { teams, memberOf } = await formTeams(f);
    const leaver = memberOf(0);
    await setJamTimes(f.eventId, { startsAt: new Date(Date.now() - HOUR) });

    // Ayrılmadan önce erişebiliyor.
    await expect(getTeamWorkspace(await freshActor(leaver.userId), f.eventId)).resolves.toBeTruthy();
    await createTask(await freshActor(leaver.userId), f.eventId, teams[0]!.id, { title: "Ana menü", assigneeId: leaver.userId });

    const { warnings } = await removeFromTeam(f.organizer, f.eventId, { userId: leaver.userId, reason: "Sağlık nedeniyle ayrıldı", leaveEvent: true });
    expect(warnings.join()).toMatch(/programcı/);

    const after = await freshActor(leaver.userId);
    expect(after.roles.some((r) => r.eventId === f.eventId && r.role === "PARTICIPANT")).toBe(false);
    await expect(getTeamWorkspace(after, f.eventId)).rejects.toMatchObject({ code: expect.stringMatching(/NOT_FOUND|FORBIDDEN/) });
    await expect(getTeamWorkspace(after, f.eventId, teams[0]!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveGameInfo(after, f.eventId, { title: "Sızma" })).rejects.toBeTruthy();
    // Eski oturumda kalan rol bilgisiyle bile takım üyeliği kontrolü geçmez.
    await expect(getTeamWorkspace(leaver, f.eventId, teams[0]!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    // Açık görev ataması kaldırıldı, değişiklik gerekçesiyle kayıtlı.
    expect(await db.teamTask.count({ where: { assigneeId: leaver.userId } })).toBe(0);
    expect(await db.teamChange.findFirst({ where: { userId: leaver.userId, action: "LEFT" } })).toMatchObject({ reason: "Sağlık nedeniyle ayrıldı" });
  });
});

describe("Kabul testi 13 — son tarihten sonra teslim", () => {
  it("süre bitince yeni sürüm, bilgi değişikliği ve kesinleştirme reddedilir", async () => {
    const f = await createEventFixture();
    await scheduleJam(f, { revealIn: -2 * HOUR, startIn: 2 * HOUR });
    const { memberOf } = await formTeams(f);
    const dev = memberOf(0);
    await setJamTimes(f.eventId, { startsAt: new Date(Date.now() - HOUR) });

    await saveGameInfo(dev, f.eventId, { title: "Yankı Mağarası", genre: "Bulmaca" });
    const v1 = await createGameVersion(dev, f.eventId, { notes: "ilk" }, html5());
    expect(v1.version.isHtml5).toBe(true);
    expect(v1.rejected.length).toBe(2); // ../kacak.js ve .env alınmadı
    expect((await db.gameBuildFile.findMany({ where: { versionId: v1.version.id } })).map((x) => x.path).sort()).toEqual(["game.js", "index.html"]);

    await setJamTimes(f.eventId, { endsAt: new Date(Date.now() - 1000) });
    await expect(createGameVersion(dev, f.eventId, { downloadUrl: "https://example.com/oyun.zip" }, null)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(saveGameInfo(dev, f.eventId, { title: "Değiştirilmiş ad" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(finalizeVersion(dev, f.eventId, v1.version.id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await db.gameVersion.count()).toBe(1);
    expect((await db.game.findFirstOrThrow()).title).toBe("Yankı Mağarası");
  });

  it("başka takımın üyesi takımın sürümünü kesinleştiremez", async () => {
    const f = await createEventFixture();
    await scheduleJam(f, { revealIn: -2 * HOUR, startIn: 2 * HOUR });
    const { memberOf } = await formTeams(f);
    await setJamTimes(f.eventId, { startsAt: new Date(Date.now() - HOUR) });
    await saveGameInfo(memberOf(0), f.eventId, { title: "A Oyunu" });
    const v = await createGameVersion(memberOf(0), f.eventId, {}, html5());
    await expect(finalizeVersion(memberOf(1), f.eventId, v.version.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

/** Teslimleri yapılmış, süresi bitmiş, jürisi ve kriterleri hazır bir Game Jam. */
async function judgedJam() {
  const f = await createEventFixture();
  await scheduleJam(f, { revealIn: -2 * HOUR, startIn: 2 * HOUR });
  const { memberOf } = await formTeams(f);
  await setJamTimes(f.eventId, { startsAt: new Date(Date.now() - HOUR) });
  await saveJuryCriteria(f.organizer, f.eventId, {
    criteria: [
      { key: "eglence", name: "Eğlence", minScore: 0, maxScore: 10, weight: 50 },
      { key: "tema", name: "Tema", minScore: 0, maxScore: 10, weight: 50 },
    ],
  });
  await saveAwardCategories(f.organizer, f.eventId, {
    categories: [
      { name: "Genel", kind: "OVERALL", winners: 1 },
      { name: "Halkın favorisi", kind: "PUBLIC_FAVORITE", winners: 1 },
    ],
  });
  await saveGameInfo(memberOf(0), f.eventId, { title: "Birinci Oyun" });
  await createGameVersion(memberOf(0), f.eventId, {}, html5());
  await saveGameInfo(memberOf(1), f.eventId, { title: "İkinci Oyun" });
  await createGameVersion(memberOf(1), f.eventId, { downloadUrl: "https://example.com/ikinci.zip" }, null);
  // Sürümler son tarihten ÖNCE oluşmuş olmalı: biraz bekleyip son tarihi şimdiye çek.
  await new Promise((r) => setTimeout(r, 50));
  await setJamTimes(f.eventId, { endsAt: new Date(Date.now() - 10) });
  const games = await db.game.findMany({ orderBy: { title: "asc" } });
  const juryA = await member(f, "JURY");
  const juryB = await member(f, "JURY");
  const criteria = await db.juryCriterion.findMany({ where: { eventId: f.eventId }, orderBy: { order: "asc" } });
  return { f, games, juryA, juryB, criteria, memberOf };
}

describe("Kabul testi 14 — başka jürinin puanı", () => {
  it("jüri yalnızca kendi değerlendirmesini okur/yazar; gönderilen değerlendirme kilitlenir", async () => {
    const { f, games, juryA, juryB, criteria } = await judgedJam();
    const game = games[0]!;
    const scores = (a: number, b: number) => ({ [criteria[0]!.id]: a, [criteria[1]!.id]: b });

    await saveEvaluation(juryA, f.eventId, game.id, { scores: scores(9, 8), feedback: "Çok eğlenceli bir oyun.", submit: true });
    // Jüri B kendi kaydını yazar; A'nın kaydı değişmez.
    await saveEvaluation(juryB, f.eventId, game.id, { scores: scores(2, 3), feedback: "" });
    const evals = await db.juryEvaluation.findMany({ where: { gameId: game.id }, include: { scores: true } });
    expect(evals).toHaveLength(2);
    const a = evals.find((e) => e.juryId === juryA.userId)!;
    expect(a.status).toBe("SUBMITTED");
    expect(a.scores.map((s) => s.score).sort()).toEqual([8, 9]);

    // B, A'nın puanlarını göremez.
    const bView = await getMyEvaluation(juryB, f.eventId, game.id);
    expect(bView.evaluation?.juryId).toBe(juryB.userId);
    expect(JSON.stringify(bView)).not.toContain(juryA.userId);

    // A gönderdiği değerlendirmeyi değiştiremez; jüri yeniden açamaz; organizatör gerekçeyle açabilir.
    await expect(saveEvaluation(juryA, f.eventId, game.id, { scores: scores(1, 1), feedback: "Fikrimi değiştirdim." })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(reopenEvaluation(juryB, f.eventId, a.id, { reason: "Puanı ben düzelteyim lütfen" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await reopenEvaluation(f.organizer, f.eventId, a.id, { reason: "Jüri yanlış oyunu puanladığını bildirdi" });
    expect((await db.juryEvaluation.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("DRAFT");

    // Jüri olmayan biri değerlendirme yapamaz; aralık dışı puan reddedilir.
    const outsider = await member(f, "INSTRUCTOR");
    await expect(saveEvaluation(outsider, f.eventId, game.id, { scores: scores(5, 5) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(saveEvaluation(juryB, f.eventId, game.id, { scores: scores(11, 5) })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("teslim süresi bitmeden değerlendirme yapılamaz", async () => {
    const { f, games, juryA, criteria } = await judgedJam();
    await setJamTimes(f.eventId, { endsAt: new Date(Date.now() + HOUR) });
    await expect(saveEvaluation(juryA, f.eventId, games[0]!.id, { scores: { [criteria[0]!.id]: 5 } })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Kabul testi 15 — geçersiz ağırlıklar", () => {
  it("toplamı 100 olmayan, sıfır veya ondalık ağırlıklar reddedilir; kayıt değişmez", async () => {
    const f = await createEventFixture();
    const base = { minScore: 0, maxScore: 10 };
    for (const weights of [[60, 30], [100, 0], [50.5, 49.5], [-10, 110]]) {
      await expect(
        saveJuryCriteria(f.organizer, f.eventId, { criteria: [{ key: "a", name: "A", ...base, weight: weights[0] }, { key: "b", name: "B", ...base, weight: weights[1] }] }),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    }
    expect(await db.juryCriterion.count({ where: { eventId: f.eventId } })).toBe(0);
  });

  it("değerlendirme başladıktan sonra kriterler değiştirilemez", async () => {
    const { f, games, juryA, criteria } = await judgedJam();
    await saveEvaluation(juryA, f.eventId, games[0]!.id, { scores: { [criteria[0]!.id]: 5 } });
    await expect(
      saveJuryCriteria(f.organizer, f.eventId, { criteria: [{ key: "eglence", name: "Eğlence", minScore: 0, maxScore: 10, weight: 100 }] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Sonuçların açıklanması (madde 13)", () => {
  it("sonuçlar açıklanana kadar gizli; açıklanınca dondurulur ve değerlendirme kapanır", async () => {
    const { f, games, juryA, criteria } = await judgedJam();
    const sc = (a: number, b: number) => ({ [criteria[0]!.id]: a, [criteria[1]!.id]: b });
    await saveEvaluation(juryA, f.eventId, games[0]!.id, { scores: sc(9, 9), feedback: "Harika iş çıkarmışsınız.", submit: true });
    await saveEvaluation(juryA, f.eventId, games[1]!.id, { scores: sc(4, 6), feedback: "Fikir güzel, cila eksik.", submit: true });
    expect(await getPublicResults(f.eventId)).toBeNull();

    await publishResults(f.organizer, f.eventId);
    const results = await getPublicResults(f.eventId);
    const overall = results!.categories.find((c) => c.kind === "OVERALL")!;
    expect(overall.results[0]).toMatchObject({ rank: 1, score: 90, game: { title: "Birinci Oyun" } });
    await expect(publishResults(f.organizer, f.eventId)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(saveEvaluation(juryA, f.eventId, games[0]!.id, { scores: sc(1, 1) })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Kabul testi 23 — HTML5 oyun izolasyonu", () => {
  it("arşivden yol geçişi ve gizli dosyalar alınmaz", () => {
    const zip = zipSync({ "../../etc/passwd.txt": strToU8("x"), "index.html": strToU8("<h1>ok</h1>"), "a/.git/config.txt": strToU8("x") });
    const result = extractHtml5Build(zip);
    expect(result.isHtml5).toBe(true);
    expect(result.files.map((x) => x.path)).toEqual(["index.html"]);
    expect(result.rejected).toHaveLength(2);
  });

  it("bozuk arşiv ve index.html'siz arşiv", () => {
    expect(() => extractHtml5Build(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toThrow(/ZIP/);
    expect(extractHtml5Build(zipSync({ "oyun.pck": strToU8("x") })).isHtml5).toBe(false);
  });

  it("oynatma tokenı imzalı, süreli ve değiştirilemez", () => {
    const id = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
    const token = createPlayToken(id);
    expect(verifyPlayToken(token)).toBe(id);
    const [, exp, sig] = token.split(".");
    expect(verifyPlayToken(`6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6c.${exp}.${sig}`)).toBeNull();
    expect(verifyPlayToken(`${id}.${Number(exp) + 999}.${sig}`)).toBeNull();
    expect(verifyPlayToken(createPlayToken(id, -10))).toBeNull();
    expect(verifyPlayToken("rastgele")).toBeNull();
  });

  it("oyun dosyaları sandbox CSP ile ve yalnızca kendi klasöründen sunulur", async () => {
    const f = await createEventFixture();
    await scheduleJam(f, { revealIn: -2 * HOUR, startIn: 2 * HOUR });
    const { memberOf } = await formTeams(f);
    await setJamTimes(f.eventId, { startsAt: new Date(Date.now() - HOUR) });
    await saveGameInfo(memberOf(0), f.eventId, { title: "İzole" });
    const { version } = await createGameVersion(memberOf(0), f.eventId, {}, html5());
    const token = createPlayToken(version.id);

    const call = (path: string[]) =>
      playRoute(new Request(`http://0.0.0.0:3000/oyun-calistir/${token}/${path.join("/")}`) as unknown as NextRequest, {
        params: Promise.resolve({ token, path }),
      });

    const res = await call(["index.html"]);
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toMatch(/^sandbox allow-scripts allow-pointer-lock;/);
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).not.toContain("allow-top-navigation");
    // Ters vekil arkasında istek adresi iç adrestir; politika yine de sitenin dış adresini (APP_URL) yazmalı.
    expect(csp).toContain(`connect-src ${new URL(process.env.APP_URL!).origin}/oyun-calistir/${token}/`);
    expect(csp).not.toContain("0.0.0.0");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("set-cookie")).toBeNull();

    expect((await call(["..", "..", "api", "dosya"])).status).toBe(404);
    expect((await call(["%2e%2e", "kacak.js"])).status).toBe(404);
    expect((await call([".env"])).status).toBe(404);
    const forged = playRoute(new Request("http://localhost:3000/x") as unknown as NextRequest, { params: Promise.resolve({ token: `${version.id}.9999999999.sahte`, path: ["index.html"] }) });
    expect((await forged).status).toBe(404);
  });
});

describe("Kabul testi 24 — eşzamanlı oylar", () => {
  it("aynı e-postanın eşzamanlı onayları tek oy sayılır", async () => {
    const { f, games } = await judgedJam();
    await setGamePublished(f.organizer, f.eventId, games[0]!.id, true);
    await setGamePublished(f.organizer, f.eventId, games[1]!.id, true);
    await setJamTimes(f.eventId, { votingStartsAt: new Date(Date.now() - HOUR), votingEndsAt: new Date(Date.now() + HOUR) });
    expect(await getPublicGame(games[0]!.slug)).toMatchObject({ playToken: expect.any(String) });

    const email = "seyirci@ogr.balikesir.edu.tr";
    await Promise.all([
      requestVote({ gameId: games[0]!.id, email }, "10.1.1.1"),
      requestVote({ gameId: games[1]!.id, email }, "10.1.1.2"),
      requestVote({ gameId: games[0]!.id, email: email.toUpperCase() }, "10.1.1.3"),
    ]);
    const links = (await db.emailOutbox.findMany({ where: { templateKey: "vote.confirm" } })).map((m) => /token=([^\s]+)/.exec(m.bodyText)![1]!);
    expect(links).toHaveLength(3);

    const outcomes = await Promise.allSettled(links.map((t) => confirmVote(decodeURIComponent(t))));
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === "rejected").every((o) => (o as PromiseRejectedResult).reason.code === "CONFLICT")).toBe(true);
    expect(await db.publicVote.count({ where: { eventId: f.eventId, confirmedAt: { not: null } } })).toBe(1);
    // Token tek kullanımlık; ham e-posta saklanmaz.
    await expect(confirmVote(decodeURIComponent(links[0]!))).rejects.toBeTruthy();
    expect(JSON.stringify(await db.publicVote.findMany())).not.toContain("seyirci");
  });

  it("izin verilmeyen alan adı, kendi takımının oyunu ve kapalı oylama reddedilir", async () => {
    const { f, games, memberOf } = await judgedJam();
    await setGamePublished(f.organizer, f.eventId, games[0]!.id, true);
    await expect(requestVote({ gameId: games[0]!.id, email: "a@gmail.com" }, "10.2.0.1")).rejects.toMatchObject({ code: "CONFLICT" });
    await setJamTimes(f.eventId, { votingStartsAt: new Date(Date.now() - HOUR), votingEndsAt: new Date(Date.now() + HOUR) });
    await expect(requestVote({ gameId: games[0]!.id, email: "a@gmail.com" }, "10.2.0.1")).rejects.toMatchObject({ code: "VALIDATION" });
    const teamEmail = (await db.user.findUniqueOrThrow({ where: { id: memberOf(0).userId } })).email;
    await expect(requestVote({ gameId: games[0]!.id, email: teamEmail }, "10.2.0.2")).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Yayınlanmamış oyuna oy verilemez.
    await expect(requestVote({ gameId: games[1]!.id, email: "b@ogr.balikesir.edu.tr" }, "10.2.0.3")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
