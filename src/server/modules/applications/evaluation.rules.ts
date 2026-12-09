import type { ApplicationStatus } from "@/generated/prisma/enums";

/**
 * Değerlendirme ve seçim kuralları (saf fonksiyonlar, birim testli).
 *
 * Puan = (organizatörlerin ağırlıklı puanlarının ortalaması, 0–100) + öncelik bonusları
 *   - Her organizatörün puanı: Σ ağırlık × (puan − min)/(max − min) ÷ Σ ağırlık × 100
 *     (organizatör tüm kriterleri puanlamadıysa yalnızca puanladığı kriterlerin ağırlığı paydaya girer)
 *   - 2. ve 3. sınıf (ayarlanabilir) ve önceki yıllarda reddedilmiş adaylar bonus alır.
 */

export interface CriterionDef {
  id: string;
  weight: number;
  minScore: number;
  maxScore: number;
  isActive: boolean;
}

export interface ScoreEntry {
  criterionId: string;
  scorerId: string;
  score: number;
}

export function computeBaseScore(criteria: readonly CriterionDef[], scores: readonly ScoreEntry[]): number | null {
  const active = new Map(criteria.filter((c) => c.isActive && c.weight > 0).map((c) => [c.id, c]));
  const byScorer = new Map<string, ScoreEntry[]>();
  for (const s of scores) {
    if (!active.has(s.criterionId)) continue;
    byScorer.set(s.scorerId, [...(byScorer.get(s.scorerId) ?? []), s]);
  }
  if (byScorer.size === 0) return null;

  let total = 0;
  for (const entries of byScorer.values()) {
    let weighted = 0;
    let weights = 0;
    for (const e of entries) {
      const c = active.get(e.criterionId)!;
      const range = c.maxScore - c.minScore;
      const normalized = range > 0 ? (e.score - c.minScore) / range : 0;
      weighted += c.weight * Math.min(1, Math.max(0, normalized));
      weights += c.weight;
    }
    total += (weighted / weights) * 100;
  }
  return total / byScorer.size;
}

export interface SelectionSettings {
  priorityClassYears: readonly number[];
  classPriorityBonus: number;
  previouslyRejectedBonus: number;
}

export function applyBonuses(
  base: number | null,
  applicant: { classYear: number; previouslyRejectedCount: number },
  settings: SelectionSettings,
): number | null {
  if (base === null) return null;
  let score = base;
  if (settings.priorityClassYears.includes(applicant.classYear)) score += settings.classPriorityBonus;
  if (applicant.previouslyRejectedCount > 0) score += settings.previouslyRejectedBonus;
  return Math.round(score * 1000) / 1000;
}

/** Kriter ağırlıkları: hepsi pozitif ve toplamı 100 olmalı (hatalı ağırlıklar reddedilir). */
export function validateWeights(weights: readonly number[]): string | null {
  if (weights.length === 0) return "En az bir kriter olmalı.";
  if (weights.some((w) => !Number.isFinite(w) || w <= 0)) return "Ağırlıklar sıfırdan büyük olmalı.";
  const sum = weights.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 100) > 0.01) return `Ağırlıkların toplamı 100 olmalı (şu an ${Math.round(sum * 100) / 100}).`;
  return null;
}

export interface RankCandidate {
  id: string;
  score: number | null;
  classYear: number;
  submittedAt: Date;
  status: ApplicationStatus;
  isManualDecision: boolean;
}

export interface SelectionResult {
  accepted: string[];
  waitlisted: string[];
  rejected: string[];
}

/**
 * Tek bir kategori için asil/yedek/red listesi önerisi.
 *  - Geri çekilen başvurular dışarıda kalır.
 *  - Gerekçeli manuel kararlar korunur ve önce yerleştirilir.
 *  - Kalanlar puana göre (yüksekten düşüğe) sıralanır; eşitlikte öncelikli sınıf, sonra erken başvuru öne geçer.
 */
export function rankCategory(
  candidates: readonly RankCandidate[],
  seats: number,
  waitlistSize: number,
  priorityClassYears: readonly number[],
): SelectionResult {
  const result: SelectionResult = { accepted: [], waitlisted: [], rejected: [] };
  const pool = candidates.filter((c) => c.status !== "WITHDRAWN");

  const manual = pool.filter((c) => c.isManualDecision);
  for (const c of manual) {
    if (c.status === "ACCEPTED") result.accepted.push(c.id);
    else if (c.status === "WAITLISTED") result.waitlisted.push(c.id);
    else if (c.status === "REJECTED") result.rejected.push(c.id);
  }

  const auto = pool
    .filter((c) => !c.isManualDecision)
    .sort((a, b) => {
      const sa = a.score ?? -Infinity;
      const sb = b.score ?? -Infinity;
      if (sb !== sa) return sb - sa;
      const pa = priorityClassYears.includes(a.classYear) ? 1 : 0;
      const pb = priorityClassYears.includes(b.classYear) ? 1 : 0;
      if (pb !== pa) return pb - pa;
      return a.submittedAt.getTime() - b.submittedAt.getTime();
    });

  for (const c of auto) {
    if (c.score !== null && result.accepted.length < seats) result.accepted.push(c.id);
    else if (c.score !== null && result.waitlisted.length < waitlistSize) result.waitlisted.push(c.id);
    else result.rejected.push(c.id);
  }
  return result;
}

/** CSV hücresi: formül enjeksiyonuna (=, +, -, @ ile başlayan değerler) karşı korumalı. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
