/**
 * E-posta içerikleri (düz metin). Faz 5'te organizatörün düzenleyebileceği veritabanı şablonlarına taşınacak;
 * buradaki metinler varsayılan şablon olarak kalacak.
 */
export interface EmailContent {
  templateKey: string;
  subject: string;
  text: string;
}

const footer = "\n\n—\nBAÜN Oyun Geliştirme Kampı ve Game Jam\nBu e-posta otomatik gönderilmiştir.";

export const emailTemplates = {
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
};
