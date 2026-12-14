import { formatDateTime } from "@/lib/format";

/**
 * E-posta içerikleri (düz metin). Buradaki metinler VARSAYILAN şablonlardır. Sistem yöneticisi bir şablonun
 * konusunu ve metnini panelden geçersiz kılabilir (EmailTemplateOverride); kuyruğa eklenirken {{değişken}}
 * yer tutucuları şablon parametreleriyle doldurulur (bkz. email/outbox.ts).
 */
export interface EmailContent {
  templateKey: string;
  subject: string;
  text: string;
  /** Geçersiz kılınmış şablonda kullanılabilecek değişkenler (şablon parametrelerinden üretilir). */
  vars?: Record<string, string>;
}

const footer = "\n\n—\nBAÜN Oyun Geliştirme Kampı ve Game Jam\nBu e-posta otomatik gönderilmiştir.";

const baseTemplates = {
  verifyEmail: (p: { eventName: string; link: string; minutes: number }): EmailContent => ({
    templateKey: "application.verifyEmail",
    subject: `${p.eventName} — e-posta doğrulama`,
    text:
      `Merhaba,\n\n${p.eventName} başvurusu için e-posta adresinizi doğrulamak üzere aşağıdaki bağlantıyı açın:\n\n${p.link}\n\n` +
      `Bağlantı ${p.minutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir. Bu isteği siz yapmadıysanız e-postayı yok sayın.` +
      footer,
  }),

  applicationReceived: (p: { eventName: string; fullName: string; trackLink: string; updated: boolean }): EmailContent => ({
    templateKey: p.updated ? "application.updated" : "application.received",
    subject: `${p.eventName} — başvurunuz ${p.updated ? "güncellendi" : "alındı"}`,
    text:
      `Merhaba ${p.fullName},\n\n${p.eventName} başvurunuz ${p.updated ? "güncellendi" : "alındı"}. ` +
      `Başvurunuzu başvuru süresi boyunca görüntüleyebilir ve güncelleyebilirsiniz:\n\n${p.trackLink}` +
      footer,
  }),

  accepted: (p: {
    eventName: string;
    fullName: string;
    deadline: string;
    activationLink: string | null;
    loginLink: string;
    fromWaitlist: boolean;
  }): EmailContent => ({
    templateKey: p.fromWaitlist ? "invitation.fromWaitlist" : "invitation.accepted",
    subject: `${p.eventName} — kabul edildiniz!`,
    text:
      `Merhaba ${p.fullName},\n\n` +
      (p.fromWaitlist
        ? `Yedek listeden ${p.eventName} etkinliğine katılmaya davet edildiniz.\n\n`
        : `Tebrikler! ${p.eventName} etkinliğine kabul edildiniz.\n\n`) +
      (p.activationLink
        ? `Sizin için bir hesap oluşturuldu. Şifrenizi belirlemek için:\n${p.activationLink}\n\n`
        : `Hesabınızla giriş yapın:\n${p.loginLink}\n\n`) +
      `Katılımınızı ${p.deadline} tarihine kadar panelden onaylamanız gerekir; onaylanmayan davetler yedek adaylara aktarılır.` +
      footer,
  }),

  waitlisted: (p: { eventName: string; fullName: string }): EmailContent => ({
    templateKey: "application.waitlisted",
    subject: `${p.eventName} — yedek listedesiniz`,
    text:
      `Merhaba ${p.fullName},\n\n${p.eventName} başvurunuz yedek listeye alındı. ` +
      `Kontenjan boşalırsa size e-posta ile davet gönderilecek.` +
      footer,
  }),

  rejected: (p: { eventName: string; fullName: string }): EmailContent => ({
    templateKey: "application.rejected",
    subject: `${p.eventName} — başvuru sonucu`,
    text:
      `Merhaba ${p.fullName},\n\nİlginiz için teşekkür ederiz. ${p.eventName} için bu dönem kontenjan sınırlı olduğundan ` +
      `başvurunuz kabul edilemedi. Gelecek etkinliklerde başvurunuz öncelikli değerlendirilecektir.` +
      footer,
  }),

  passwordReset: (p: { link: string; minutes: number }): EmailContent => ({
    templateKey: "auth.passwordReset",
    subject: "Şifre sıfırlama",
    text:
      `Merhaba,\n\nŞifrenizi sıfırlamak için aşağıdaki bağlantıyı açın:\n\n${p.link}\n\n` +
      `Bağlantı ${p.minutes} dakika geçerlidir ve tek kullanımlıktır. Bu isteği siz yapmadıysanız e-postayı yok sayın.` +
      footer,
  }),
  trainingChanged: (p: { eventName: string; title: string; change: string; when: string; location: string; link: string }): EmailContent => ({
    templateKey: "training.changed",
    subject: `${p.eventName} — program değişikliği: ${p.title}`,
    text:
      `Merhaba,

"${p.title}" eğitiminde değişiklik var: ${p.change}

` +
      `Güncel zaman: ${p.when}
Konum: ${p.location}

Programın tamamı: ${p.link}` +
      footer,
  }),

  attendanceWarning: (p: { eventName: string; fullName: string; ratePercent: number; minRatePercent: number; link: string }): EmailContent => ({
    templateKey: "attendance.warning",
    subject: `${p.eventName} — devamsızlık uyarısı`,
    text:
      `Merhaba ${p.fullName},

${p.eventName} eğitimlerindeki devam oranınız %${p.ratePercent}. ` +
      `Katılım belgesi ve yarışmaya katılım için en az %${p.minRatePercent} devam gerekiyor.

` +
      `Yoklama durumunuzu buradan görebilirsiniz: ${p.link}` +
      footer,
  }),
  teamAssigned: (p: { eventName: string; fullName: string; teamName: string; teammates: string; link: string }): EmailContent => ({
    templateKey: "team.assigned",
    subject: `${p.eventName} — takımınız belli oldu: ${p.teamName}`,
    text:
      `Merhaba ${p.fullName},

${p.eventName} için takımınız oluşturuldu.

Takım: ${p.teamName}
Üyeler: ${p.teammates}

` +
      `Takım çalışma alanınız: ${p.link}` +
      footer,
  }),

  themeRevealed: (p: { eventName: string; theme: string; link: string }): EmailContent => ({
    templateKey: "jam.themeRevealed",
    subject: `${p.eventName} — Game Jam teması açıklandı!`,
    text: `Merhaba,

${p.eventName} Game Jam teması: "${p.theme}"

Kurallar ve geri sayım: ${p.link}

İyi eğlenceler!` + footer,
  }),

  deadlineExtended: (p: { eventName: string; endsAt: Date; reason: string; link: string }): EmailContent => ({
    templateKey: "jam.deadlineExtended",
    subject: `${p.eventName} — teslim süresi uzatıldı`,
    text:
      `Merhaba,

Game Jam teslim süresi uzatıldı. Yeni son tarih: ` +
      `${new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(p.endsAt)}
` +
      `Gerekçe: ${p.reason}

${p.link}` +
      footer,
  }),

  supportRequested: (p: { eventName: string; teamName: string; title: string; link: string }): EmailContent => ({
    templateKey: "support.requested",
    subject: `${p.eventName} — ${p.teamName} destek istiyor`,
    text: `Merhaba,

${p.teamName} yeni bir destek talebi açtı: "${p.title}"

Talepler: ${p.link}` + footer,
  }),

  voteConfirm: (p: { eventName: string; gameTitle: string; link: string; minutes: number }): EmailContent => ({
    templateKey: "vote.confirm",
    subject: `${p.eventName} — halkın favorisi oyunuzu onaylayın`,
    text:
      `Merhaba,

"${p.gameTitle}" için verdiğiniz oyu onaylamak üzere aşağıdaki bağlantıyı açın:

${p.link}

` +
      `Bağlantı ${p.minutes} dakika geçerlidir. Her e-posta adresiyle etkinlik başına yalnızca bir oy verilebilir. ` +
      `Bu isteği siz yapmadıysanız e-postayı yok sayın.` +
      footer,
  }),

  resultsPublished: (p: { eventName: string; link: string }): EmailContent => ({
    templateKey: "jury.resultsPublished",
    subject: `${p.eventName} — sonuçlar açıklandı`,
    text: `Merhaba,

${p.eventName} Game Jam sonuçları açıklandı. Sonuçlar ve oyunlar: ${p.link}

Katılımınız için teşekkürler!` + footer,
  }),

  announcement: (p: { eventName: string; title: string; body: string; link: string }): EmailContent => ({
    templateKey: "announcement.published",
    subject: `${p.eventName} — ${p.title}`,
    text: `${p.body}\n\nAyrıntılar: ${p.link}` + footer,
  }),

  reminder: (p: { eventName: string; fullName: string; topic: string; message: string; link: string }): EmailContent => ({
    templateKey: `reminder.${p.topic}`,
    subject: `${p.eventName} — hatırlatma`,
    text: `Merhaba ${p.fullName},\n\n${p.message}\n\n${p.link}` + footer,
  }),

  certificateIssued: (p: { eventName: string; fullName: string; title: string; link: string; verifyLink: string }): EmailContent => ({
    templateKey: "certificate.issued",
    subject: `${p.eventName} — belgeniz hazır`,
    text:
      `Merhaba ${p.fullName},\n\n"${p.title}" belgeniz düzenlendi. Panelden PDF olarak indirebilirsiniz:\n${p.link}\n\n` +
      `Belgenin geçerliliği şu adresten doğrulanabilir:\n${p.verifyLink}` +
      footer,
  }),
};

function toVar(value: unknown): string {
  if (value instanceof Date) return formatDateTime(value);
  if (typeof value === "boolean") return value ? "evet" : "hayır";
  if (value === null || value === undefined) return "";
  return String(value);
}

type Templates = typeof baseTemplates;

/** Her şablonun çıktısına parametrelerini {{değişken}} olarak ekler. */
export const emailTemplates = Object.fromEntries(
  Object.entries(baseTemplates).map(([name, fn]) => [
    name,
    (p: Record<string, unknown>) => ({
      ...(fn as (x: Record<string, unknown>) => EmailContent)(p),
      vars: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, toVar(v)])),
    }),
  ]),
) as unknown as Templates;

/**
 * Panelden düzenlenebilen şablonlar ve kullanılabilecek değişkenler.
 * Anahtar, kuyruğa yazılan templateKey ile aynıdır.
 */
export const EMAIL_TEMPLATE_CATALOG: ReadonlyArray<{ key: string; label: string; vars: readonly string[] }> = [
  { key: "application.verifyEmail", label: "Başvuru: e-posta doğrulama", vars: ["eventName", "link", "minutes"] },
  { key: "application.received", label: "Başvuru alındı", vars: ["eventName", "fullName", "trackLink"] },
  { key: "application.updated", label: "Başvuru güncellendi", vars: ["eventName", "fullName", "trackLink"] },
  { key: "invitation.accepted", label: "Kabul ve katılım daveti", vars: ["eventName", "fullName", "deadline", "activationLink", "loginLink"] },
  { key: "invitation.fromWaitlist", label: "Yedekten davet", vars: ["eventName", "fullName", "deadline", "activationLink", "loginLink"] },
  { key: "application.waitlisted", label: "Yedek liste", vars: ["eventName", "fullName"] },
  { key: "application.rejected", label: "Başvuru sonucu (ret)", vars: ["eventName", "fullName"] },
  { key: "auth.passwordReset", label: "Şifre sıfırlama", vars: ["link", "minutes"] },
  { key: "training.changed", label: "Eğitim değişikliği", vars: ["eventName", "title", "change", "when", "location", "link"] },
  { key: "attendance.warning", label: "Devam uyarısı", vars: ["eventName", "fullName", "ratePercent", "minRatePercent", "link"] },
  { key: "team.assigned", label: "Takım ataması", vars: ["eventName", "fullName", "teamName", "teammates", "link"] },
  { key: "jam.themeRevealed", label: "Tema açıklandı", vars: ["eventName", "theme", "link"] },
  { key: "jam.deadlineExtended", label: "Süre uzatıldı", vars: ["eventName", "endsAt", "reason", "link"] },
  { key: "support.requested", label: "Destek talebi", vars: ["eventName", "teamName", "title", "link"] },
  { key: "vote.confirm", label: "Halk oylaması onayı", vars: ["eventName", "gameTitle", "link", "minutes"] },
  { key: "jury.resultsPublished", label: "Sonuçlar açıklandı", vars: ["eventName", "link"] },
  { key: "announcement.published", label: "Duyuru", vars: ["eventName", "title", "body", "link"] },
  { key: "reminder.application", label: "Hatırlatma: başvuru son günü", vars: ["eventName", "fullName", "message", "link"] },
  { key: "reminder.invitation", label: "Hatırlatma: katılım onayı", vars: ["eventName", "fullName", "message", "link"] },
  { key: "reminder.training", label: "Hatırlatma: yaklaşan eğitim", vars: ["eventName", "fullName", "message", "link"] },
  { key: "reminder.submission", label: "Hatırlatma: oyun teslimi", vars: ["eventName", "fullName", "message", "link"] },
  { key: "reminder.jury", label: "Hatırlatma: jüri değerlendirmesi", vars: ["eventName", "fullName", "message", "link"] },
  { key: "certificate.issued", label: "Belge düzenlendi", vars: ["eventName", "fullName", "title", "link", "verifyLink"] },
];

/** {{değişken}} yer tutucularını doldurur; bilinmeyen değişken boş bırakılır. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g, (_m, name: string) => vars[name] ?? "");
}
