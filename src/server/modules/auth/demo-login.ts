import "server-only";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { createSession, type SessionMeta } from "@/server/auth/session";
import { getEnv } from "@/server/env";

/**
 * Tanıtım sitesi için tek tıkla demo girişi (DEMO_LOGIN=1). Şifre tarayıcıya hiç gönderilmez.
 * Liste sabittir ve sistem yöneticisini içermez; yönetici hesabına yalnızca şifreyle girilir.
 */
export const DEMO_ACCOUNTS = {
  organizator: { email: "organizator@demo.balikesir.edu.tr", label: "Organizatör", hint: "Etkinlik, başvuru ve raporlar" },
  egitmen: { email: "egitmen@demo.balikesir.edu.tr", label: "Eğitmen", hint: "Dersler ve yoklama" },
  juri: { email: "juri@demo.balikesir.edu.tr", label: "Jüri", hint: "Oyun değerlendirme" },
  katilimci: { email: "katilimci1@ogr.demo.balikesir.edu.tr", label: "Katılımcı", hint: "Öğrenci görünümü" },
} as const;

export const isDemoLoginEnabled = () => getEnv().DEMO_LOGIN === "1";

export async function demoLogin(role: unknown, meta: SessionMeta & { ipAddress: string }) {
  if (!isDemoLoginEnabled()) throw errors.forbidden("Demo girişi kapalı.");
  if (typeof role !== "string" || !Object.hasOwn(DEMO_ACCOUNTS, role)) throw errors.validation("Geçersiz demo hesabı.");
  await enforceRateLimit(`login:demo:${meta.ipAddress}`, RATE_LIMITS.loginPerIp);

  const { email } = DEMO_ACCOUNTS[role as keyof typeof DEMO_ACCOUNTS];
  const user = await db.user.findUnique({ where: { email }, select: { id: true, isActive: true, isSystemAdmin: true } });
  if (!user?.isActive || user.isSystemAdmin) throw errors.validation("Bu demo hesabı kullanılamıyor.");

  await createSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await writeAudit(db, {
    actorId: user.id,
    action: "auth.login",
    entityType: "User",
    entityId: user.id,
    metadata: { demo: true },
    ipAddress: meta.ipAddress,
  });
}
