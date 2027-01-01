/**
 * Örnek etkinliklerin takvimi kurulum gününe göre kayar: seed dosyalarındaki tarihler "bugün 10 Aralık 2026"
 * varsayılarak yazılmıştır ve gerçek kurulum gününe tam gün farkıyla taşınır. Böylece demo ne zaman kurulursa
 * kurulsun bir etkinlik eğitim aşamasında, bir etkinliğin başvurusu açık olur. 2024 arşivi kaymaz.
 */
const DAY = 86_400_000;
const ISTANBUL_OFFSET = 3 * 3_600_000; // Türkiye'de yaz saati uygulaması yok
const WRITTEN_FOR = Date.UTC(2026, 11, 10);

/** 2026 Güz eğitim aşamasının seed dosyasındaki başlangıcı; yarım kalan kurulumda takvim bundan geri hesaplanır. */
export const ANCHOR = { slug: "baun-game-jam-2026-guz", trainingStart: "2026-11-25" } as const;

const parse = (iso: string) => Date.parse(`${iso}+03:00`);
const shiftForDay = (now: Date) => Math.floor((now.getTime() + ISTANBUL_OFFSET) / DAY) * DAY - WRITTEN_FOR;
const shiftFromAnchor = (trainingStartsAt: Date) => trainingStartsAt.getTime() - parse(`${ANCHOR.trainingStart}T09:00:00`);

/**
 * İstanbul saatiyle yazılmış bir tarihi (2027-01-03T09:00:00) kaydıran fonksiyon. Etkinlik daha önce
 * oluşturulduysa `existingTrainingStart` verilir ve o günkü takvim aynen kullanılır.
 */
export function demoCalendar(now: Date, existingTrainingStart?: Date | null) {
  const shift = existingTrainingStart ? shiftFromAnchor(existingTrainingStart) : shiftForDay(now);
  return (iso: string) => new Date(parse(iso) + shift);
}

/** Seed boyunca tek takvim kullanılır (betik gece yarısını geçse bile tarihler tutarlı kalır). */
let calendar = demoCalendar(new Date());
export const demoAt = (iso: string) => calendar(iso);

/** Önceki bir seed etkinliği oluşturup yarıda kaldıysa kalan veriler de ilk günün takvimiyle yazılır. */
export function reuseDemoCalendar(existingTrainingStart: Date | null | undefined) {
  if (existingTrainingStart) calendar = demoCalendar(new Date(), existingTrainingStart);
}

const dayFormatter = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" });
/** Metin içinde kullanılan kısa tarih: "26 Aralık". */
export const demoDay = (iso: string) => dayFormatter.format(demoAt(iso));
