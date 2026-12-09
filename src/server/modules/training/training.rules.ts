import type { AttendanceStatus, TrainingStaffRole } from "@/generated/prisma/enums";

/** Eğitim, yoklama ve hakediş kuralları (saf fonksiyonlar, birim testli). */

export function minutesBetween(startsAt: Date, endsAt: Date): number {
  return Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000);
}

/** QR ile yoklama: oturum başlangıcından itibaren `lateAfterMinutes` geçtiyse "geç". */
export function checkInStatus(sessionStartsAt: Date, now: Date, lateAfterMinutes: number): "PRESENT" | "LATE" {
  return now.getTime() > sessionStartsAt.getTime() + lateAfterMinutes * 60_000 ? "LATE" : "PRESENT";
}

/** QR yoklaması yalnızca oturumdan 15 dk önce ile bitişten `graceMinutes` sonrası arasında kabul edilir. */
export function isCheckInWindowOpen(session: { startsAt: Date; endsAt: Date }, now: Date, graceMinutes: number): boolean {
  const opens = session.startsAt.getTime() - 15 * 60_000;
  const closes = session.endsAt.getTime() + graceMinutes * 60_000;
  return now.getTime() >= opens && now.getTime() <= closes;
}

export interface AttendanceSummary {
  /** Devam oranına giren (başlamış, iptal edilmemiş, mazeretli olmayan) oturum sayısı. */
  countedSessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  /** 0–100; hiç sayılan oturum yoksa null. */
  ratePercent: number | null;
  meetsRequirement: boolean;
}

/**
 * Devam oranı = katıldığı oturum / sayılan oturum.
 *  - Yalnızca başlamış ve iptal edilmemiş oturumlar sayılır (`heldSessionIds`).
 *  - Mazeretli devamsızlık paydadan düşülür.
 *  - Kaydı olmayan oturum mazeretsiz devamsızlıktır.
 *  - Geç katılım, ayara göre tam katılım ya da yarım katılım sayılır.
 */
export function summarizeAttendance(
  heldSessionIds: readonly string[],
  records: ReadonlyArray<{ sessionId: string; status: AttendanceStatus }>,
  options: { minRatePercent: number; lateCountsAsPresent: boolean },
): AttendanceSummary {
  const bySession = new Map(records.map((r) => [r.sessionId, r.status]));
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;
  for (const id of heldSessionIds) {
    const status = bySession.get(id) ?? "ABSENT";
    if (status === "PRESENT") present++;
    else if (status === "LATE") late++;
    else if (status === "EXCUSED") excused++;
    else absent++;
  }
  const counted = heldSessionIds.length - excused;
  const attended = present + (options.lateCountsAsPresent ? late : late * 0.5);
  const ratePercent = counted > 0 ? Math.round((attended / counted) * 1000) / 10 : null;
  return {
    countedSessions: counted,
    present,
    late,
    excused,
    absent,
    ratePercent,
    meetsRequirement: ratePercent === null ? true : ratePercent >= options.minRatePercent,
  };
}

export interface RateCandidate {
  id: string;
  role: TrainingStaffRole;
  userId: string | null;
  sessionId: string | null;
  hourlyRate: number;
}

/**
 * Bir görevli için geçerli tarifeyi seçer. Öncelik: oturum+kişi > kişi > oturum+rol > rol varsayılanı.
 * Eğitmen ve yardımcı eğitmen tarifeleri birbirinden bağımsızdır (rol her zaman eşleşmelidir).
 */
export function resolveRate(
  rates: readonly RateCandidate[],
  staff: { userId: string; sessionId: string; role: TrainingStaffRole },
): RateCandidate | null {
  const sameRole = rates.filter((r) => r.role === staff.role);
  const pick = (pred: (r: RateCandidate) => boolean) => sameRole.find(pred) ?? null;
  return (
    pick((r) => r.userId === staff.userId && r.sessionId === staff.sessionId) ??
    pick((r) => r.userId === staff.userId && r.sessionId === null) ??
    pick((r) => r.userId === null && r.sessionId === staff.sessionId) ??
    pick((r) => r.userId === null && r.sessionId === null)
  );
}

/**
 * Tutar = dakika / 60 × saatlik ücret, kuruşa (yarım yukarı) yuvarlanır.
 * Kayan nokta hatasından kaçınmak için hesap tam sayı kuruş üzerinden yapılır (277,775 → 277,78).
 */
export function payoutAmount(minutes: number, hourlyRate: number): number {
  const rateCents = Math.round(hourlyRate * 100);
  return Math.round((minutes * rateCents) / 60) / 100;
}

/** Bir günün oturumlarını takvim görünümü için gruplar (Türkiye saatine göre). */
export function groupByDay<T extends { startsAt: Date }>(items: readonly T[]): Array<{ day: string; items: T[] }> {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
  const groups = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    const day = fmt.format(item.startsAt);
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, items: list }));
}
