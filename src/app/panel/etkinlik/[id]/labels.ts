export const APP_STATUS_LABELS = {
  SUBMITTED: "Gönderildi",
  UNDER_REVIEW: "İnceleniyor",
  ACCEPTED: "Asil",
  WAITLISTED: "Yedek",
  REJECTED: "Red",
  WITHDRAWN: "Geri çekildi",
} as const;

export const CATEGORY_LABELS = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" } as const;

export const INVITATION_LABELS = {
  PENDING: "Yanıt bekleniyor",
  CONFIRMED: "Onayladı",
  DECLINED: "Reddetti",
  EXPIRED: "Süresi doldu",
} as const;

export const EMAIL_STATUS_LABELS = {
  PENDING: "Kuyrukta",
  SENDING: "Gönderiliyor",
  SENT: "Gönderildi",
  FAILED: "Başarısız",
} as const;
