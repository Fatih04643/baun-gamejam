import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "../db";
import { isProduction } from "../env";
import { generateToken, hashToken } from "./tokens";

/**
 * Sunucu taraflı oturum yönetimi.
 *  - Çerezde yalnızca rastgele token vardır (HttpOnly, Secure, SameSite=Lax).
 *  - Veritabanında token'ın SHA-256 özeti tutulur; oturum tek tek veya toptan iptal edilebilir.
 *  - Mutlak süre 7 gün, hareketsizlik süresi 24 saat.
 */
const ABSOLUTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const IDLE_TTL_MS = 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 10 * 60 * 1000;

function cookieName(): string {
  // __Host- öneki: yalnızca HTTPS, Domain özniteliği yok, Path=/ (alt alan adlarından çerez enjeksiyonunu engeller).
  return isProduction() ? "__Host-session" : "session";
}

export interface SessionMeta {
  ipAddress?: string;
  userAgent?: string;
}

export async function createSession(userId: string, meta: SessionMeta = {}): Promise<void> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + ABSOLUTE_TTL_MS);

  await db.session.create({
    data: {
      id: hashToken(token),
      userId,
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent?.slice(0, 255),
    },
  });

  const store = await cookies();
  store.set(cookieName(), token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

const sessionUserSelect = {
  id: true,
  email: true,
  fullName: true,
  isActive: true,
  isSystemAdmin: true,
  mustChangePassword: true,
} as const;

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  isSystemAdmin: boolean;
  mustChangePassword: boolean;
};

export interface CurrentSession {
  sessionId: string;
  user: SessionUser;
}

/** İstek başına bir kez çözülür (React cache). Geçersiz/iptal edilmiş/süresi dolmuş oturumlar null döner. */
export const getCurrentSession = cache(async (): Promise<CurrentSession | null> => {
  const store = await cookies();
  const token = store.get(cookieName())?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { id: hashToken(token) },
    include: { user: { select: sessionUserSelect } },
  });
  if (!session) return null;

  const now = Date.now();
  const expired =
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= now ||
    now - session.lastSeenAt.getTime() > IDLE_TTL_MS;
  if (expired || !session.user.isActive) return null;

  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
  }

  const { id, email, fullName, isSystemAdmin, mustChangePassword } = session.user;
  return { sessionId: session.id, user: { id, email, fullName, isSystemAdmin, mustChangePassword } };
});

/** Mevcut oturumu sonlandırır (çıkış). */
export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(cookieName())?.value;
  if (token) {
    await db.session.updateMany({
      where: { id: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  store.delete(cookieName());
}

/** Kullanıcının tüm oturumlarını iptal eder (şifre değişikliği, hesap pasifleştirme). */
export async function revokeUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
