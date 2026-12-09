import { describe, expect, it } from "vitest";
import {
  applyBonuses,
  computeBaseScore,
  csvCell,
  rankCategory,
  validateWeights,
  type RankCandidate,
} from "@/server/modules/applications/evaluation.rules";

const criteria = [
  { id: "a", weight: 60, minScore: 0, maxScore: 10, isActive: true },
  { id: "b", weight: 40, minScore: 0, maxScore: 10, isActive: true },
  { id: "old", weight: 50, minScore: 0, maxScore: 10, isActive: false },
];

describe("ağırlıklı puan", () => {
  it("tek değerlendirici için ağırlıklı yüzde hesaplar", () => {
    expect(computeBaseScore(criteria, [
      { criterionId: "a", scorerId: "u1", score: 10 },
      { criterionId: "b", scorerId: "u1", score: 5 },
    ])).toBeCloseTo(80);
  });
  it("değerlendiricilerin ortalamasını alır ve pasif kriteri yok sayar", () => {
    expect(computeBaseScore(criteria, [
      { criterionId: "a", scorerId: "u1", score: 10 },
      { criterionId: "b", scorerId: "u1", score: 10 },
      { criterionId: "a", scorerId: "u2", score: 0 },
      { criterionId: "b", scorerId: "u2", score: 0 },
      { criterionId: "old", scorerId: "u2", score: 10 },
    ])).toBeCloseTo(50);
  });
  it("puan yoksa null döner", () => {
    expect(computeBaseScore(criteria, [])).toBeNull();
  });
});

describe("bonuslar", () => {
  const settings = { priorityClassYears: [2, 3], classPriorityBonus: 5, previouslyRejectedBonus: 3 };
  it("öncelikli sınıf ve önceki ret bonusunu ekler (kabul testi 03)", () => {
    expect(applyBonuses(70, { classYear: 2, previouslyRejectedCount: 1 }, settings)).toBe(78);
    expect(applyBonuses(70, { classYear: 4, previouslyRejectedCount: 0 }, settings)).toBe(70);
    expect(applyBonuses(null, { classYear: 2, previouslyRejectedCount: 1 }, settings)).toBeNull();
  });
});

describe("ağırlık doğrulama", () => {
  it("toplamı 100 olmayan veya sıfır/negatif ağırlıkları reddeder", () => {
    expect(validateWeights([50, 50])).toBeNull();
    expect(validateWeights([50, 40])).toMatch(/100/);
    expect(validateWeights([100, 0])).toMatch(/sıfırdan büyük/);
    expect(validateWeights([120, -20])).toMatch(/sıfırdan büyük/);
    expect(validateWeights([])).not.toBeNull();
  });
});

describe("sıralama", () => {
  const c = (id: string, score: number | null, extra: Partial<RankCandidate> = {}): RankCandidate => ({
    id,
    score,
    classYear: 4,
    submittedAt: new Date("2026-12-01T10:00:00Z"),
    status: "UNDER_REVIEW",
    isManualDecision: false,
    ...extra,
  });

  it("puana göre asil/yedek/red ayırır; puansızlar ve geri çekilenler asil olamaz", () => {
    const r = rankCategory([c("1", 90), c("2", 80), c("3", 70), c("4", null), c("5", 99, { status: "WITHDRAWN" })], 1, 1, [2, 3]);
    expect(r).toEqual({ accepted: ["1"], waitlisted: ["2"], rejected: ["3", "4"] });
  });

  it("eşitlikte öncelikli sınıf, sonra erken başvuru öne geçer", () => {
    const r = rankCategory(
      [
        c("late", 80, { submittedAt: new Date("2026-12-05") }),
        c("early", 80, { submittedAt: new Date("2026-12-02") }),
        c("second-year", 80, { classYear: 2, submittedAt: new Date("2026-12-09") }),
      ],
      3,
      0,
      [2, 3],
    );
    expect(r.accepted).toEqual(["second-year", "early", "late"]);
  });

  it("manuel kararlar korunur ve kontenjandan önce yerleşir", () => {
    const r = rankCategory([c("top", 95), c("manual", 10, { status: "ACCEPTED", isManualDecision: true })], 1, 1, []);
    expect(r.accepted).toEqual(["manual"]);
    expect(r.waitlisted).toEqual(["top"]);
  });
});

describe("CSV hücresi", () => {
  it("formül enjeksiyonunu etkisizleştirir ve tırnakları kaçırır", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+90532")).toBe(`"'+90532"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell("Ayşe")).toBe(`"Ayşe"`);
    expect(csvCell(null)).toBe(`""`);
  });
});
