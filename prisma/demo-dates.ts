/**
 * Örnek etkinliklerin takvimi kurulum gününe göre kayar: seed dosyalarındaki tarihler "bugün 10 Aralık 2026"
 * varsayılarak yazılmıştır ve gerçek kurulum gününe tam gün farkıyla taşınır. Böylece demo ne zaman kurulursa
 * kurulsun bir etkinlik eğitim aşamasında, bir etkinliğin başvurusu açık olur. 2024 arşivi kaymaz.
 */
const DAY = 86_400_000;
const ISTANBUL_OFFSET = 3 * 3_600_000; // Türkiye'de yaz saati uygulaması yok
const WRITTEN_FOR = Date.UTC(2026, 11, 10);

/** Verilen "şimdi" için, İstanbul saatiyle yazılmış bir tarihi (2026-12-26T09:00:00) kaydıran fonksiyon. */
export function demoCalendar(now: Date) {
  const today = Math.floor((now.getTime() + ISTANBUL_OFFSET) / DAY) * DAY;
  const shift = today - WRITTEN_FOR;
  return (iso: string) => new Date(Date.parse(`${iso}+03:00`) + shift);
}

/** Seed boyunca tek takvim kullanılır (betik gece yarısını geçse bile tarihler tutarlı kalır). */
export const demoAt = demoCalendar(new Date());

const dayFormatter = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" });
/** Metin içinde kullanılan kısa tarih: "26 Aralık". */
export const demoDay = (iso: string) => dayFormatter.format(demoAt(iso));
