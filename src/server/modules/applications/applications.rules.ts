import type { EventPhaseType, EventStatus } from "@/generated/prisma/enums";

/** Saf iş kuralları — birim testlerle doğrulanır. */

export interface EventWindow {
  status: EventStatus;
  decisionsPublishedAt: Date | null;
  phases: ReadonlyArray<{ type: EventPhaseType; startsAt: Date; endsAt: Date }>;
}

/** Başvuru alınabilir mi? Etkinlik yayında, başvuru aşaması içinde ve sonuçlar henüz açıklanmamış olmalı. */
export function isApplicationOpen(event: EventWindow, now = new Date()): boolean {
  if (event.status !== "PUBLISHED" || event.decisionsPublishedAt) return false;
  const phase = event.phases.find((p) => p.type === "APPLICATION");
  return !!phase && phase.startsAt <= now && now <= phase.endsAt;
}

/**
 * Yalnızca izin verilen üniversite alan adlarından e-posta kabul edilir. Alt alan adı hilelerine karşı
 * tam eşleşme yapılır ("x@ogr.balikesir.edu.tr.evil.com" veya "x@evilbalikesir.edu.tr" reddedilir).
 */
export function isAllowedUniversityEmail(email: string, allowedDomains: readonly string[]): boolean {
  const at = email.lastIndexOf("@");
  if (at < 1) return false;
  const domain = email.slice(at + 1).toLowerCase();
  return allowedDomains.includes(domain);
}

/** "0532 123 45 67", "+90 532…", "532…" → "+905321234567"; geçersizse null. */
export function normalizeTurkishMobile(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const match = /^(?:\+90|0090|90|0)?(5\d{9})$/.exec(digits);
  return match ? `+90${match[1]}` : null;
}

/** GitHub profil adresinden kullanıcı adını çıkarır; github.com dışındaki adresleri reddeder. */
export function parseGithubUsername(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !["github.com", "www.github.com"].includes(parsed.hostname)) return null;
    const user = parsed.pathname.split("/").filter(Boolean)[0];
    return user && /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/.test(user) ? user : null;
  } catch {
    return null;
  }
}
