import { z } from "zod";

/**
 * Event.settings JSON alanının şeması. Kaynak kodda sabit olmaması gereken küçük ayarlar burada,
 * ilişkisel bütünlük gerektirenler (kontenjan, kriter, form alanı) ayrı tablolardadır.
 * Okunan her değer bu şemadan geçirilir; eksik alanlar varsayılanla doldurulur.
 */
export const eventSettingsSchema = z.object({
  selection: z
    .object({
      /** Öncelik verilecek sınıflar (varsayılan 2. ve 3. sınıf). */
      priorityClassYears: z.array(z.int().min(1).max(7)).default([2, 3]),
      /** Öncelikli sınıflara eklenecek puan. */
      classPriorityBonus: z.number().min(0).max(100).default(5),
      /** Önceki yıllarda reddedilmiş adaylara eklenecek puan. */
      previouslyRejectedBonus: z.number().min(0).max(100).default(3),
    })
    .prefault({}),
  invitation: z
    .object({
      /** Kabul edilen adayın katılımı onaylaması için verilen gün sayısı. */
      responseDays: z.int().min(1).max(30).default(5),
    })
    .prefault({}),
  attendance: z
    .object({
      /** Belge almak için gereken asgari devam yüzdesi. */
      minRatePercent: z.number().min(0).max(100).default(70),
      /** Oturum başlangıcından bu kadar dakika sonra gelen "geç" sayılır. */
      lateAfterMinutes: z.int().min(0).max(120).default(10),
      /** Geç katılım devam oranında tam katılım mı sayılır? */
      lateCountsAsPresent: z.boolean().default(true),
      /** QR yoklama kodunun geçerlilik süresi (saniye); kod bu aralıkla yenilenir. */
      qrTtlSeconds: z.int().min(15).max(600).default(60),
      /** QR ile yoklama, oturum bitiminden sonra bu kadar dakika daha açık kalır. */
      qrGraceMinutes: z.int().min(0).max(120).default(15),
    })
    .prefault({}),
  uploads: z
    .object({
      transcriptMaxMb: z.number().min(1).max(10).default(10),
      /** Eğitim materyali (PDF, sunum, kaynak kodu arşivi, görsel) en büyük boyutu. */
      materialMaxMb: z.number().min(1).max(20).default(20),
    })
    .prefault({}),
});

export type EventSettings = z.infer<typeof eventSettingsSchema>;

export function parseEventSettings(raw: unknown): EventSettings {
  return eventSettingsSchema.parse(raw ?? {});
}

export const DEFAULT_EVENT_SETTINGS: EventSettings = parseEventSettings({});
