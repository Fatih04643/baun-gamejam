import type { ParticipantCategory } from "@/generated/prisma/enums";
import { validateWeights } from "../applications/evaluation.rules";

/** Game Jam kuralları (saf fonksiyonlar, birim testli). */

// ───────────────────────────── Tohumlu rastgelelik ─────────────────────────────

/** Tohumdan 32 bit tam sayı (FNV-1a). */
function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: küçük, hızlı ve tekrar üretilebilir PRNG. Aynı tohum aynı diziyi verir. */
export function seededRandom(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ───────────────────────────── Takım oluşturma ─────────────────────────────

export interface TeamConfig {
  teamCount: number;
  programmersPerTeam: number;
  designersPerTeam: number;
  distributeExtras: boolean;
}

export interface FormationParticipant {
  userId: string;
  category: ParticipantCategory;
}

export interface ProposedTeam {
  number: number;
  members: FormationParticipant[];
}

export type FormationResult = { ok: true; teams: ProposedTeam[]; warnings: string[] } | { ok: false; error: string };

const CATEGORY_TR: Record<ParticipantCategory, string> = { PROGRAMMER: "programcı", DESIGNER: "tasarımcı" };

/**
 * Kurallara uygun, dengeli ve rastgele takım ataması.
 *  - Her takıma `programmersPerTeam` programcı ve `designersPerTeam` tasarımcı düşer.
 *  - Bir kategoride yeterli kişi yoksa takım ÜRETİLMEZ (kabul testi 10) — eksik takım kurulmaz.
 *  - Fazla kişi varsa (ayar açıksa) takımlara sırayla dağıtılır; takım büyüklükleri en fazla 1 farklı olur.
 *  - Aynı tohum ve katılımcı listesi aynı sonucu verir (sonuç ön izlemesi ve denetim için).
 */
export function buildTeams(participants: readonly FormationParticipant[], config: TeamConfig, seed: string): FormationResult {
  if (config.teamCount < 1) return { ok: false, error: "Takım sayısı en az 1 olmalı." };
  if (config.programmersPerTeam + config.designersPerTeam < 1) return { ok: false, error: "Takım başına en az bir kişi olmalı." };
  if (new Set(participants.map((p) => p.userId)).size !== participants.length) return { ok: false, error: "Katılımcı listesinde tekrar var." };

  const perTeam: Record<ParticipantCategory, number> = { PROGRAMMER: config.programmersPerTeam, DESIGNER: config.designersPerTeam };
  // Girdi sırasından bağımsız olsun: önce kimliğe göre sırala, sonra tohumla karıştır.
  const sorted = [...participants].sort((a, b) => a.userId.localeCompare(b.userId));
  const random = seededRandom(seed);
  const pools: Record<ParticipantCategory, FormationParticipant[]> = {
    PROGRAMMER: shuffle(sorted.filter((p) => p.category === "PROGRAMMER"), random),
    DESIGNER: shuffle(sorted.filter((p) => p.category === "DESIGNER"), random),
  };

  const warnings: string[] = [];
  for (const category of ["PROGRAMMER", "DESIGNER"] as const) {
    const needed = perTeam[category] * config.teamCount;
    const available = pools[category].length;
    if (available < needed) {
      return {
        ok: false,
        error: `Yetersiz ${CATEGORY_TR[category]}: ${config.teamCount} takım için ${needed} ${CATEGORY_TR[category]} gerekiyor, ${available} var. Takım sayısını veya dağılımı değiştirin.`,
      };
    }
    if (available > needed) {
      if (!config.distributeExtras) {
        return { ok: false, error: `${available - needed} ${CATEGORY_TR[category]} açıkta kalıyor. Takım sayısını artırın veya fazlaların dağıtılmasına izin verin.` };
      }
      warnings.push(`${available - needed} fazla ${CATEGORY_TR[category]} takımlara dağıtıldı.`);
    }
  }

  const teams: ProposedTeam[] = Array.from({ length: config.teamCount }, (_, i) => ({ number: i + 1, members: [] }));
  for (const category of ["PROGRAMMER", "DESIGNER"] as const) {
    const pool = pools[category];
    const base = perTeam[category] * config.teamCount;
    pool.slice(0, base).forEach((p, i) => teams[Math.floor(i / perTeam[category])]!.members.push(p));
    // Fazlalar: o an en küçük takıma (eşitlikte rastgele sırada) eklenir → büyüklük farkı en fazla 1.
    for (const extra of pool.slice(base)) {
      const order = shuffle(teams, random).sort((a, b) => a.members.length - b.members.length);
      order[0]!.members.push(extra);
    }
  }
  return { ok: true, teams, warnings };
}

/** Bir takımın yapılandırmaya uygunluğu (manuel değişiklik sonrası uyarı için). */
export function teamCompositionIssues(members: ReadonlyArray<{ category: ParticipantCategory }>, config: TeamConfig): string[] {
  const count = (c: ParticipantCategory) => members.filter((m) => m.category === c).length;
  const issues: string[] = [];
  if (count("PROGRAMMER") < config.programmersPerTeam) issues.push(`programcı sayısı ${count("PROGRAMMER")}/${config.programmersPerTeam}`);
  if (count("DESIGNER") < config.designersPerTeam) issues.push(`tasarımcı sayısı ${count("DESIGNER")}/${config.designersPerTeam}`);
  return issues;
}

// ───────────────────────────── Game Jam zamanlaması ─────────────────────────────

export interface JamTimes {
  themeRevealAt: Date;
  startsAt: Date;
  endsAt: Date;
}

/** Tema yalnızca açıklanma anından itibaren okunabilir (kabul testi 11). */
export function isThemeRevealed(jam: Pick<JamTimes, "themeRevealAt">, now: Date): boolean {
  return now.getTime() >= jam.themeRevealAt.getTime();
}

export type JamState = "UPCOMING" | "RUNNING" | "ENDED";

export function jamState(jam: JamTimes, now: Date): JamState {
  if (now < jam.startsAt) return "UPCOMING";
  if (now <= jam.endsAt) return "RUNNING";
  return "ENDED";
}

/** Teslim yalnızca yarışma başladıktan sonra ve son tarihe kadar kabul edilir (kabul testi 13). */
export function canSubmitAt(jam: Pick<JamTimes, "startsAt" | "endsAt">, now: Date): boolean {
  return now >= jam.startsAt && now <= jam.endsAt;
}

// ───────────────────────────── Yaratıcı girdiler ─────────────────────────────

/** "#a1b2c3" / "A1B2C3" → "#A1B2C3"; geçersizse null. */
export function normalizeColor(value: string): string | null {
  const v = value.trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(v) ? `#${v.toUpperCase()}` : null;
}

export interface CreativeConfig {
  conceptCount: number;
  colorCount: number;
  sentenceCount: number;
}

/** Eksik girdi sayısı (takip ekranı için). */
export function missingCreativeCount(inputs: ReadonlyArray<{ kind: "CONCEPT" | "COLOR" | "SENTENCE" }>, config: CreativeConfig): number {
  const have = (k: "CONCEPT" | "COLOR" | "SENTENCE") => inputs.filter((i) => i.kind === k).length;
  return (
    Math.max(0, config.conceptCount - have("CONCEPT")) +
    Math.max(0, config.colorCount - have("COLOR")) +
    Math.max(0, config.sentenceCount - have("SENTENCE"))
  );
}

// ───────────────────────────── Jüri ─────────────────────────────

export interface JuryCriterionInput {
  key: string;
  name: string;
  minScore: number;
  maxScore: number;
  weight: number;
}

/** Kriter seti doğrulaması: ağırlık toplamı 100, geçerli aralık, benzersiz anahtar (kabul testi 15). */
export function validateJuryCriteria(criteria: readonly JuryCriterionInput[]): string | null {
  const weightError = validateWeights(criteria.map((c) => c.weight));
  if (weightError) return weightError;
  if (criteria.some((c) => !Number.isInteger(c.weight))) return "Ağırlıklar tam sayı olmalı.";
  if (new Set(criteria.map((c) => c.key)).size !== criteria.length) return "Kriter anahtarları benzersiz olmalı.";
  for (const c of criteria) {
    if (!Number.isInteger(c.minScore) || !Number.isInteger(c.maxScore) || c.minScore < 0 || c.maxScore > 100 || c.maxScore <= c.minScore) {
      return `"${c.name}" için puan aralığı geçersiz (en az < en çok, 0–100).`;
    }
  }
  return null;
}

/** Tek değerlendirmenin 0–100 arası ağırlıklı puanı. Eksik kriter varsa null. */
export function weightedScore(
  criteria: ReadonlyArray<{ id: string; minScore: number; maxScore: number; weight: number }>,
  scores: ReadonlyMap<string, number>,
): number | null {
  let total = 0;
  let weights = 0;
  for (const c of criteria) {
    const s = scores.get(c.id);
    if (s === undefined) return null;
    total += c.weight * ((s - c.minScore) / (c.maxScore - c.minScore));
    weights += c.weight;
  }
  return weights > 0 ? Math.round((total / weights) * 100 * 1000) / 1000 : null;
}

export interface RankEntry {
  gameId: string;
  /** Ana ölçüt (nihai puan veya oy sayısı). */
  score: number;
  /** Eşitlik bozucular, sırasıyla (büyük olan önde). */
  tieBreakers: number[];
  /** Son eşitlik bozucu: kesin teslim anı (erken olan önde). */
  submittedAt: Date | null;
}

/**
 * Sıralama ve eşitlik kuralları:
 *  1. Ana puan (büyük önde)
 *  2. Eşitlik bozucular sırayla (ör. en yüksek ağırlıklı kriterin ortalaması, halk oyu)
 *  3. Daha erken kesin teslim
 *  Hepsi eşitse aynı sırayı paylaşırlar (1, 1, 3 …).
 */
export function rankEntries(entries: readonly RankEntry[]): Array<RankEntry & { rank: number }> {
  const compare = (a: RankEntry, b: RankEntry) => {
    if (b.score !== a.score) return b.score - a.score;
    for (let i = 0; i < Math.max(a.tieBreakers.length, b.tieBreakers.length); i++) {
      const d = (b.tieBreakers[i] ?? 0) - (a.tieBreakers[i] ?? 0);
      if (d !== 0) return d;
    }
    const at = a.submittedAt?.getTime() ?? Number.POSITIVE_INFINITY;
    const bt = b.submittedAt?.getTime() ?? Number.POSITIVE_INFINITY;
    return at === bt ? 0 : at < bt ? -1 : 1;
  };
  const sorted = [...entries].sort((a, b) => compare(a, b) || a.gameId.localeCompare(b.gameId));
  const ranked: Array<RankEntry & { rank: number }> = [];
  sorted.forEach((e, i) => {
    const prev = ranked[i - 1];
    ranked.push({ ...e, rank: prev && compare(prev, e) === 0 ? prev.rank : i + 1 });
  });
  return ranked;
}

// ───────────────────────────── HTML5 oyun arşivi ─────────────────────────────

/** Oynatılmasına izin verilen dosya türleri ve sunulacak MIME türleri. */
export const BUILD_MIME: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  wasm: "application/wasm",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml",
  data: "application/octet-stream",
  pck: "application/octet-stream",
  bin: "application/octet-stream",
  unityweb: "application/octet-stream",
  br: "application/octet-stream",
  gz: "application/octet-stream",
};

/**
 * Arşivdeki yolu güvenli hale getirir. Mutlak yol, "..", ters bölü, kontrol karakteri ve izin verilmeyen
 * uzantılar reddedilir (null). Klasör girdileri için de null döner.
 */
export function sanitizeBuildPath(raw: string): string | null {
  if (!raw || raw.length > 300 || raw.endsWith("/")) return null;
  if (/[\u0000-\u001f\\]/.test(raw) || raw.startsWith("/") || /^[a-zA-Z]:/.test(raw)) return null;
  const parts = raw.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return null;
  if (parts[0] === "__MACOSX" || parts.some((p) => p.startsWith("."))) return null;
  const ext = parts.at(-1)!.split(".").pop()!.toLowerCase();
  return ext in BUILD_MIME ? parts.join("/") : null;
}

/** Arşiv tek bir kök klasör içeriyorsa (ör. "oyun/index.html") o klasörü kök kabul eder. */
export function stripCommonRoot(paths: readonly string[]): { root: string; paths: string[] } {
  const first = paths[0]?.split("/")[0];
  if (first && paths.every((p) => p.includes("/") && p.split("/")[0] === first)) {
    return { root: `${first}/`, paths: paths.map((p) => p.slice(first.length + 1)) };
  }
  return { root: "", paths: [...paths] };
}

/** GitHub depo bağlantısı: yalnızca https://github.com/sahip/depo biçimi. */
export function normalizeGithubRepoUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.hostname !== "github.com") return null;
    const [owner, repo] = url.pathname.replace(/\/+$/, "").replace(/\.git$/, "").split("/").filter(Boolean);
    if (!owner || !repo || !/^[A-Za-z0-9-]{1,39}$/.test(owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo)) return null;
    return `https://github.com/${owner}/${repo}`;
  } catch {
    return null;
  }
}

/** Oyun sayfası için URL'de güvenli kısa ad. */
export function slugify(value: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u" };
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıİöşü]/g, (ch) => map[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
