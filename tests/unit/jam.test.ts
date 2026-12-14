import { describe, expect, it } from "vitest";
import {
  buildTeams,
  canSubmitAt,
  isThemeRevealed,
  jamState,
  normalizeGithubRepoUrl,
  rankEntries,
  sanitizeBuildPath,
  slugify,
  stripCommonRoot,
  teamCompositionIssues,
  validateJuryCriteria,
  weightedScore,
  type FormationParticipant,
} from "@/server/modules/jam/jam.rules";

const people = (p: number, d: number): FormationParticipant[] => [
  ...Array.from({ length: p }, (_, i) => ({ userId: `p-${String(i).padStart(2, "0")}`, category: "PROGRAMMER" as const })),
  ...Array.from({ length: d }, (_, i) => ({ userId: `d-${String(i).padStart(2, "0")}`, category: "DESIGNER" as const })),
];
const config = { teamCount: 3, programmersPerTeam: 2, designersPerTeam: 1, distributeExtras: true };

describe("takım oluşturma (madde 10)", () => {
  it("kabul testi 10: tasarımcı yetersizse hiç takım üretilmez", () => {
    const result = buildTeams(people(6, 2), config, "tohum");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Yetersiz tasarımcı: 3 takım için 3 tasarımcı gerekiyor, 2 var/);
  });

  it("programcı yetersizse de reddeder", () => {
    expect(buildTeams(people(5, 3), config, "x").ok).toBe(false);
  });

  it("her takım kurala uygun; herkes tam olarak bir takımda", () => {
    const result = buildTeams(people(6, 3), config, "tohum");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.teams).toHaveLength(3);
    for (const t of result.teams) expect(teamCompositionIssues(t.members, config)).toEqual([]);
    const ids = result.teams.flatMap((t) => t.members.map((m) => m.userId));
    expect(new Set(ids).size).toBe(9);
  });

  it("fazlalar dengeli dağıtılır (büyüklük farkı en fazla 1)", () => {
    const result = buildTeams(people(8, 4), config, "denge");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sizes = result.teams.map((t) => t.members.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(12);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it("fazlalara izin verilmiyorsa reddeder", () => {
    expect(buildTeams(people(7, 3), { ...config, distributeExtras: false }, "x").ok).toBe(false);
  });

  it("aynı tohum aynı sonucu, farklı tohum farklı sonucu verir; girdi sırası önemsizdir", () => {
    const a = buildTeams(people(6, 3), config, "aynı");
    const b = buildTeams([...people(6, 3)].reverse(), config, "aynı");
    const c = buildTeams(people(6, 3), config, "başka");
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).not.toEqual(JSON.stringify(c));
  });

  it("tekrarlanan katılımcıyı reddeder", () => {
    expect(buildTeams([...people(6, 3), { userId: "p-00", category: "PROGRAMMER" }], config, "x").ok).toBe(false);
  });
});

describe("Game Jam zamanlaması", () => {
  const jam = {
    themeRevealAt: new Date("2026-12-26T09:00:00Z"),
    startsAt: new Date("2026-12-26T10:00:00Z"),
    endsAt: new Date("2026-12-28T10:00:00Z"),
  };
  it("tema açıklanma anından önce gizli (kabul testi 11)", () => {
    expect(isThemeRevealed(jam, new Date("2026-12-26T08:59:59Z"))).toBe(false);
    expect(isThemeRevealed(jam, new Date("2026-12-26T09:00:00Z"))).toBe(true);
  });
  it("teslim yalnızca başlangıç ile son tarih arasında (kabul testi 13)", () => {
    expect(canSubmitAt(jam, new Date("2026-12-26T09:59:59Z"))).toBe(false);
    expect(canSubmitAt(jam, new Date("2026-12-27T00:00:00Z"))).toBe(true);
    expect(canSubmitAt(jam, new Date("2026-12-28T10:00:00Z"))).toBe(true);
    expect(canSubmitAt(jam, new Date("2026-12-28T10:00:01Z"))).toBe(false);
  });
  it("durum", () => {
    expect(jamState(jam, new Date("2026-12-25T00:00:00Z"))).toBe("UPCOMING");
    expect(jamState(jam, new Date("2026-12-27T00:00:00Z"))).toBe("RUNNING");
    expect(jamState(jam, new Date("2026-12-29T00:00:00Z"))).toBe("ENDED");
  });
});

describe("jüri kriterleri ve puanlama (madde 13)", () => {
  const valid = [
    { key: "eglence", name: "Eğlence", minScore: 0, maxScore: 10, weight: 40 },
    { key: "tema", name: "Temaya uygunluk", minScore: 0, maxScore: 10, weight: 30 },
    { key: "teknik", name: "Teknik", minScore: 1, maxScore: 5, weight: 30 },
  ];
  it("geçerli set kabul edilir", () => expect(validateJuryCriteria(valid)).toBeNull());
  it("kabul testi 15: ağırlık toplamı 100 değilse reddedilir", () => {
    expect(validateJuryCriteria([{ ...valid[0]!, weight: 50 }, valid[1]!, valid[2]!])).toMatch(/100/);
  });
  it("negatif/sıfır, ondalık ağırlık ve tekrar eden anahtar reddedilir", () => {
    expect(validateJuryCriteria([{ ...valid[0]!, weight: 0 }, { ...valid[1]!, weight: 70 }, valid[2]!])).not.toBeNull();
    expect(validateJuryCriteria([{ ...valid[0]!, weight: 39.5 }, { ...valid[1]!, weight: 30.5 }, valid[2]!])).not.toBeNull();
    expect(validateJuryCriteria([valid[0]!, { ...valid[1]!, key: "eglence" }, valid[2]!])).toMatch(/benzersiz/);
  });
  it("geçersiz aralık reddedilir", () => {
    expect(validateJuryCriteria([{ ...valid[0]!, minScore: 10, maxScore: 10 }, valid[1]!, valid[2]!])).toMatch(/aralığı/);
  });
  it("ağırlıklı puan aralığa göre normalize edilir", () => {
    const c = valid.map((v, i) => ({ ...v, id: `c${i}` }));
    expect(weightedScore(c, new Map([["c0", 10], ["c1", 10], ["c2", 5]]))).toBe(100);
    expect(weightedScore(c, new Map([["c0", 0], ["c1", 0], ["c2", 1]]))).toBe(0);
    expect(weightedScore(c, new Map([["c0", 5], ["c1", 10], ["c2", 3]]))).toBe(65);
    expect(weightedScore(c, new Map([["c0", 5]]))).toBeNull();
  });
});

describe("sıralama ve eşitlik kuralları", () => {
  const d = (s: string) => new Date(s);
  it("eşitlik bozucular ve teslim zamanı sırayla uygulanır", () => {
    const ranked = rankEntries([
      { gameId: "a", score: 80, tieBreakers: [70], submittedAt: d("2026-12-28T09:00:00Z") },
      { gameId: "b", score: 80, tieBreakers: [75], submittedAt: d("2026-12-28T09:30:00Z") },
      { gameId: "c", score: 90, tieBreakers: [0], submittedAt: null },
      { gameId: "d", score: 80, tieBreakers: [70], submittedAt: d("2026-12-28T08:00:00Z") },
    ]);
    expect(ranked.map((r) => [r.gameId, r.rank])).toEqual([["c", 1], ["b", 2], ["d", 3], ["a", 4]]);
  });
  it("tamamen eşitse aynı sırayı paylaşır", () => {
    const t = d("2026-12-28T09:00:00Z");
    const ranked = rankEntries([
      { gameId: "a", score: 50, tieBreakers: [], submittedAt: t },
      { gameId: "b", score: 50, tieBreakers: [], submittedAt: t },
      { gameId: "c", score: 40, tieBreakers: [], submittedAt: t },
    ]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3]);
  });
});

describe("HTML5 arşiv yolları (kabul testi 23)", () => {
  it.each(["../etc/passwd", "a/../../x.js", "/abs/index.html", "C:/win/index.html", "a\\b.js", ".env", "x/.git/config", "__MACOSX/a.js", "a//b.js", "evil.php", "run.exe", "a/\u0000.js"])(
    "reddeder: %s",
    (p) => expect(sanitizeBuildPath(p)).toBeNull(),
  );
  it.each(["index.html", "build/game.wasm", "assets/img/kahraman.png", "Build/oyun.data"])("kabul eder: %s", (p) => {
    expect(sanitizeBuildPath(p)).toBe(p);
  });
  it("ortak kök klasörü kaldırır", () => {
    expect(stripCommonRoot(["oyun/index.html", "oyun/a.js"]).paths).toEqual(["index.html", "a.js"]);
    expect(stripCommonRoot(["index.html", "a/b.js"]).paths).toEqual(["index.html", "a/b.js"]);
  });
});

describe("bağlantılar ve kısa ad", () => {
  it("yalnızca github.com depo bağlantıları kabul edilir", () => {
    expect(normalizeGithubRepoUrl("https://github.com/ali/oyun.git/")).toBe("https://github.com/ali/oyun");
    expect(normalizeGithubRepoUrl("http://github.com/ali/oyun")).toBeNull();
    expect(normalizeGithubRepoUrl("https://github.com.evil.com/ali/oyun")).toBeNull();
    expect(normalizeGithubRepoUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeGithubRepoUrl("https://github.com/ali")).toBeNull();
  });
  it("Türkçe karakterleri dönüştürür", () => {
    expect(slugify("Işık Çağı: Gölge Şövalyesi!")).toBe("isik-cagi-golge-sovalyesi");
  });
});
