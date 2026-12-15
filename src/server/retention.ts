import "server-only";
import { db } from "./db";

const DAY = 86_400_000;

/**
 * Veri saklama politikası (docs/tehdit-analizi.md → "Veri saklama ve silme"). Yalnızca işlevini yitirmiş
 * kayıtlar silinir; başvuru, yoklama, puan, hakediş, belge ve denetim kayıtları etkinlik geçmişi olarak korunur.
 */
export const RETENTION = {
  /** Süresi dolmuş veya iptal edilmiş oturumlar (IP ve tarayıcı bilgisi içerir). */
  sessionsDays: 30,
  /** Kullanılmış / süresi dolmuş tek kullanımlık bağlantılar (doğrulama, aktivasyon, sıfırlama). */
  tokensDays: 7,
  /** Gönderilmiş e-postaların metni (kişisel bilgi ve bağlantı içerir); başarısız olanlar inceleme için daha uzun. */
  sentEmailsDays: 90,
  failedEmailsDays: 180,
  /** Okunmuş uygulama içi bildirimler. */
  readNotificationsDays: 180,
} as const;

export async function runRetention(now = new Date()) {
  const before = (days: number) => new Date(now.getTime() - days * DAY);
  const [sessions, tokens, emails, failed, notifications, buckets] = await db.$transaction([
    db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: before(RETENTION.sessionsDays) } }, { revokedAt: { lt: before(RETENTION.sessionsDays) } }] } }),
    db.authToken.deleteMany({ where: { OR: [{ expiresAt: { lt: before(RETENTION.tokensDays) } }, { usedAt: { lt: before(RETENTION.tokensDays) } }] } }),
    db.emailOutbox.deleteMany({ where: { status: "SENT", sentAt: { lt: before(RETENTION.sentEmailsDays) } } }),
    db.emailOutbox.deleteMany({ where: { status: "FAILED", createdAt: { lt: before(RETENTION.failedEmailsDays) } } }),
    db.notification.deleteMany({ where: { readAt: { lt: before(RETENTION.readNotificationsDays) } } }),
    db.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }),
  ]);
  return { sessions: sessions.count, tokens: tokens.count, emails: emails.count + failed.count, notifications: notifications.count, rateLimitBuckets: buckets.count };
}
