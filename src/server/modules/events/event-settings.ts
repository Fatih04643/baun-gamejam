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
      /** Takım logosu, oyun kapağı ve ekran görüntüsü. */
      imageMaxMb: z.number().min(1).max(10).default(5),
      /** Oyun dosyası (HTML5 için index.html içeren ZIP). */
      gameBuildMaxMb: z.number().min(1).max(20).default(20),
    })
    .prefault({}),
  creative: z
    .object({
      /** Katılımcıdan istenen kavram, renk ve cümle sayıları (0 = istenmez). */
      conceptCount: z.int().min(0).max(5).default(2),
      colorCount: z.int().min(0).max(5).default(2),
      sentenceCount: z.int().min(0).max(3).default(1),
      /** Girdilerin düzenlenebileceği son an (ISO). Boşsa takımlar oluşturulana kadar düzenlenebilir. */
      deadline: z.iso.datetime({ offset: true }).nullable().default(null),
    })
    .prefault({}),
  teams: z
    .object({
      teamCount: z.int().min(1).max(100).default(8),
      programmersPerTeam: z.int().min(0).max(10).default(2),
      designersPerTeam: z.int().min(0).max(10).default(1),
      /** Kontenjandan fazla katılımcı varsa takımlara dengeli dağıtılır; kapalıysa oluşturma reddedilir. */
      distributeExtras: z.boolean().default(true),
    })
    .prefault({}),
  voting: z
    .object({
      /** Halkın favorisi oylamasında kabul edilen e-posta alan adları (boş = hepsi). */
      allowedEmailDomains: z.array(z.string().regex(/^[a-z0-9.-]+$/)).default(["balikesir.edu.tr", "ogr.balikesir.edu.tr"]),
    })
    .prefault({}),
  reminders: z
    .object({
      /** Hatırlatmaların ne kadar önce gönderileceği (saat). 0 = gönderilmez. */
      applicationHours: z.int().min(0).max(240).default(48),
      invitationHours: z.int().min(0).max(240).default(24),
      trainingHours: z.int().min(0).max(240).default(24),
      submissionHours: z.int().min(0).max(72).default(6),
      /** Teslim süresi bittikten sonra eksik değerlendirmesi olan jüriye (saat aralığıyla) hatırlatma. */
      juryEveryHours: z.int().min(0).max(240).default(24),
    })
    .prefault({}),
  media: z
    .object({
      photoMaxMb: z.number().min(1).max(20).default(10),
      /** Bu kadar açık bildirim alan içerik moderasyona kadar otomatik gizlenir. */
      autoHideReports: z.int().min(1).max(20).default(3),
      /** Katılımcılar herkese açık paylaşım yapabilir mi? Kapalıysa yalnızca etkinlik içi. */
      participantsCanPostPublic: z.boolean().default(true),
    })
    .prefault({}),
  certificates: z
    .object({
      /** Katılımcı belgesi için devam koşulu (attendance.minRatePercent) uygulanır mı? */
      requireAttendance: z.boolean().default(true),
      /** Katılımcı belgesi için oyun teslimi zorunlu mu? */
      requireSubmission: z.boolean().default(false),
      /** Jüri belgesi için gönderilmiş en az bu kadar değerlendirme gerekir. */
      juryMinEvaluations: z.int().min(0).max(100).default(1),
    })
    .prefault({}),
});

export type EventSettings = z.infer<typeof eventSettingsSchema>;

export function parseEventSettings(raw: unknown): EventSettings {
  return eventSettingsSchema.parse(raw ?? {});
}

export const DEFAULT_EVENT_SETTINGS: EventSettings = parseEventSettings({});
