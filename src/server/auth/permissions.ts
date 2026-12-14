import type { EventRole } from "@/generated/prisma/enums";

/**
 * YETKİ MATRİSİ — etkinlik bazlı izinler ve bu izne sahip roller.
 * Tüm yetki kontrolleri SUNUCU tarafında bu tablo üzerinden yapılır; arayüzdeki gizleme yalnızca kolaylıktır.
 * Sistem yöneticisi tüm etkinlik izinlerine sahiptir. Kaynak sahipliği kontrolleri (ör. "jüri yalnızca kendi
 * puanını değiştirir") ayrıca ilgili servis içinde yapılır.
 *
 * docs/yetki-matrisi.md bu tablodan üretilmiştir; değişiklikte ikisi birlikte güncellenmelidir.
 */
export const EVENT_PERMISSIONS = {
  "event.viewInternal": ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"],
  "event.update": ["ORGANIZER"],
  "event.changeStatus": ["ORGANIZER"],
  "event.manageMembers": ["ORGANIZER"],
  "event.manageTheme": ["ORGANIZER"],
  "event.viewAudit": ["ORGANIZER"],
  "application.list": ["ORGANIZER"],
  "application.viewTranscript": ["ORGANIZER"],
  "application.score": ["ORGANIZER"],
  "application.decide": ["ORGANIZER"],
  "application.export": ["ORGANIZER"],
  "invitation.manage": ["ORGANIZER"],
  "email.monitor": ["ORGANIZER"],
  // Faz 3 — eğitim kampı, yoklama, hakediş
  "training.manage": ["ORGANIZER"],
  /** Materyal paylaşma, soru cevaplama, yoklama alma: yalnızca GÖREVLİ OLDUĞU oturumlarda (servis kontrol eder). */
  "training.teach": ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"],
  "training.attend": ["PARTICIPANT"],
  "attendance.manage": ["ORGANIZER"],
  "fee.manage": ["ORGANIZER"],
  /** Yalnızca KENDİ hakedişleri (servis kontrol eder). */
  "fee.viewOwn": ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"],
  // Faz 4 — yaratıcı girdiler, takımlar, Game Jam, teslim, jüri
  /** Kendi yaratıcı girdileri; takım çalışma alanı, görevler, devlog, oyun teslimi: yalnızca KENDİ takımı (servis kontrol eder). */
  "team.participate": ["PARTICIPANT"],
  "team.manage": ["ORGANIZER"],
  "jam.manage": ["ORGANIZER"],
  /** Destek taleplerini görme ve yanıtlama. */
  "support.respond": ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"],
  "game.publish": ["ORGANIZER"],
  "jury.manage": ["ORGANIZER"],
  /** Yalnızca KENDİ değerlendirmeleri (servis kontrol eder). */
  "jury.evaluate": ["JURY"],
  // Faz 5 — duyuru, medya, sertifika, sponsor/bütçe, organizasyon, raporlar
  "announcement.manage": ["ORGANIZER"],
  /** Fotoğraf/video paylaşma, beğeni, yorum, etiket, bildirim: etkinliğin her aktif üyesi. */
  "media.post": ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"],
  "media.moderate": ["ORGANIZER"],
  "certificate.manage": ["ORGANIZER"],
  /** Sponsor, bütçe, envanter, çalışma alanı, ikram ve organizatör görevleri. */
  "organization.manage": ["ORGANIZER"],
  "report.view": ["ORGANIZER"],
} as const satisfies Record<string, readonly EventRole[]>;

export type EventPermission = keyof typeof EVENT_PERMISSIONS;

/** Etkinlikten bağımsız işlemler — yalnızca sistem yöneticisi. */
export const GLOBAL_PERMISSIONS = ["event.create", "user.manage", "reference.manage", "emailTemplate.manage", "report.compare"] as const;
export type GlobalPermission = (typeof GLOBAL_PERMISSIONS)[number];

export interface ActorRole {
  eventId: string;
  role: EventRole;
  isActive: boolean;
}

/** Yetki kararını vermek için gereken asgari kullanıcı bilgisi. */
export interface Actor {
  userId: string;
  isSystemAdmin: boolean;
  roles: readonly ActorRole[];
}

export function hasEventPermission(actor: Actor, eventId: string, permission: EventPermission): boolean {
  if (actor.isSystemAdmin) return true;
  const allowed: readonly EventRole[] = EVENT_PERMISSIONS[permission];
  return actor.roles.some((r) => r.isActive && r.eventId === eventId && allowed.includes(r.role));
}

export function hasGlobalPermission(actor: Actor, permission: GlobalPermission): boolean {
  return actor.isSystemAdmin && GLOBAL_PERMISSIONS.includes(permission);
}

export function hasEventRole(actor: Actor, eventId: string, role: EventRole): boolean {
  return actor.roles.some((r) => r.isActive && r.eventId === eventId && r.role === role);
}
