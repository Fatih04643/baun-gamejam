import { describe, expect, it } from "vitest";
import {
  checkInStatus,
  groupByDay,
  isCheckInWindowOpen,
  payoutAmount,
  resolveRate,
  summarizeAttendance,
  type RateCandidate,
} from "@/server/modules/training/training.rules";

const t = (iso: string) => new Date(`${iso}+03:00`);

describe("yoklama: geç kalma ve QR penceresi", () => {
  const start = t("2026-12-01T10:00:00");
  it("eşikten önce gelen katıldı, sonra gelen geç sayılır", () => {
    expect(checkInStatus(start, t("2026-12-01T10:10:00"), 10)).toBe("PRESENT");
    expect(checkInStatus(start, t("2026-12-01T10:10:01"), 10)).toBe("LATE");
  });
  it("QR yalnızca başlangıçtan 15 dk önce ile bitiş + tolerans arasında açıktır", () => {
    const session = { startsAt: start, endsAt: t("2026-12-01T12:00:00") };
    expect(isCheckInWindowOpen(session, t("2026-12-01T09:44:00"), 15)).toBe(false);
    expect(isCheckInWindowOpen(session, t("2026-12-01T09:45:00"), 15)).toBe(true);
    expect(isCheckInWindowOpen(session, t("2026-12-01T12:15:00"), 15)).toBe(true);
    expect(isCheckInWindowOpen(session, t("2026-12-01T12:16:00"), 15)).toBe(false);
  });
});

describe("devam oranı", () => {
  const held = ["a", "b", "c", "d"];
  const opts = { minRatePercent: 70, lateCountsAsPresent: true };

  it("kaydı olmayan oturum devamsızlık sayılır", () => {
    const s = summarizeAttendance(held, [{ sessionId: "a", status: "PRESENT" }], opts);
    expect(s).toMatchObject({ present: 1, absent: 3, ratePercent: 25, meetsRequirement: false });
  });

  it("mazeretli devamsızlık paydadan düşülür", () => {
    const s = summarizeAttendance(
      held,
      [
        { sessionId: "a", status: "PRESENT" },
        { sessionId: "b", status: "PRESENT" },
        { sessionId: "c", status: "EXCUSED" },
        { sessionId: "d", status: "LATE" },
      ],
      opts,
    );
    expect(s.countedSessions).toBe(3);
    expect(s.ratePercent).toBe(100);
  });

  it("ayara göre geç katılım yarım sayılabilir", () => {
    const records = [
      { sessionId: "a", status: "LATE" as const },
      { sessionId: "b", status: "LATE" as const },
      { sessionId: "c", status: "PRESENT" as const },
      { sessionId: "d", status: "PRESENT" as const },
    ];
    expect(summarizeAttendance(held, records, opts).ratePercent).toBe(100);
    expect(summarizeAttendance(held, records, { ...opts, lateCountsAsPresent: false }).ratePercent).toBe(75);
  });

  it("henüz yapılmış oturum yoksa oran yoktur ve koşul ihlal edilmemiş sayılır", () => {
    expect(summarizeAttendance([], [], opts)).toMatchObject({ ratePercent: null, meetsRequirement: true });
  });

  it("yapılmamış (listede olmayan) oturumun kaydı hesaba katılmaz", () => {
    const s = summarizeAttendance(["a"], [{ sessionId: "a", status: "PRESENT" }, { sessionId: "z", status: "ABSENT" }], opts);
    expect(s.ratePercent).toBe(100);
  });
});

describe("ücret tarifesi seçimi", () => {
  const rates: RateCandidate[] = [
    { id: "rol", role: "INSTRUCTOR", userId: null, sessionId: null, hourlyRate: 500 },
    { id: "yardimci", role: "ASSISTANT", userId: null, sessionId: null, hourlyRate: 300 },
    { id: "kisi", role: "INSTRUCTOR", userId: "u1", sessionId: null, hourlyRate: 800 },
    { id: "oturum", role: "INSTRUCTOR", userId: null, sessionId: "s2", hourlyRate: 650 },
    { id: "kisi-oturum", role: "INSTRUCTOR", userId: "u1", sessionId: "s1", hourlyRate: 1000 },
  ];
  it("öncelik: kişi+eğitim > kişi > eğitim > rol", () => {
    expect(resolveRate(rates, { userId: "u1", sessionId: "s1", role: "INSTRUCTOR" })?.id).toBe("kisi-oturum");
    expect(resolveRate(rates, { userId: "u1", sessionId: "s2", role: "INSTRUCTOR" })?.id).toBe("kisi");
    expect(resolveRate(rates, { userId: "u2", sessionId: "s2", role: "INSTRUCTOR" })?.id).toBe("oturum");
    expect(resolveRate(rates, { userId: "u2", sessionId: "s9", role: "INSTRUCTOR" })?.id).toBe("rol");
  });
  it("eğitmen ve yardımcı eğitmen tarifeleri birbirinden bağımsızdır", () => {
    expect(resolveRate(rates, { userId: "u1", sessionId: "s1", role: "ASSISTANT" })?.id).toBe("yardimci");
    expect(resolveRate(rates.filter((r) => r.role === "INSTRUCTOR"), { userId: "u1", sessionId: "s1", role: "ASSISTANT" })).toBeNull();
  });
  it("tutar dakika/60 × saatlik ücret, kuruşa yuvarlanır", () => {
    expect(payoutAmount(90, 750)).toBe(1125);
    expect(payoutAmount(50, 333.33)).toBe(277.78);
    expect(payoutAmount(0, 750)).toBe(0);
  });
});

describe("takvim gruplama", () => {
  it("oturumları İstanbul saatine göre günlere ayırır ve sıralar", () => {
    const groups = groupByDay([
      { id: 2, startsAt: t("2026-12-02T10:00:00") },
      { id: 1, startsAt: t("2026-12-01T23:30:00") },
      { id: 3, startsAt: t("2026-12-02T00:30:00") },
    ]);
    expect(groups.map((g) => g.day)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(groups[1]!.items.map((i) => i.id)).toEqual([3, 2]);
  });
});
