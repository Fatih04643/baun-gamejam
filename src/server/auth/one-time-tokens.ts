import "server-only";
import type { TokenPurpose } from "@/generated/prisma/enums";
import type { Db } from "../db";
import { errors } from "../errors";
import { generateToken, hashToken } from "./tokens";

export const TOKEN_TTL_MS = {
  EMAIL_VERIFICATION: 30 * 60 * 1000,
  APPLICATION_ACCESS: 2 * 60 * 60 * 1000,
  PASSWORD_RESET: 30 * 60 * 1000,
} as const;

export interface IssueTokenOptions {
  purpose: TokenPurpose;
  email: string;
  ttlMs?: number;
  expiresAt?: Date;
  userId?: string | null;
  applicationId?: string | null;
  eventId?: string | null;
}

/** Token üretir; ham değer yalnızca çağırana (e-posta bağlantısına/çereze) döner, veritabanına özeti yazılır. */
export async function issueToken(client: Db, options: IssueTokenOptions): Promise<string> {
  const raw = generateToken();
  const expiresAt = options.expiresAt ?? new Date(Date.now() + (options.ttlMs ?? 30 * 60 * 1000));
  await client.authToken.create({
    data: {
      purpose: options.purpose,
      tokenHash: hashToken(raw),
      email: options.email,
      userId: options.userId ?? null,
      applicationId: options.applicationId ?? null,
      eventId: options.eventId ?? null,
      expiresAt,
    },
  });
  return raw;
}

const INVALID = "Bağlantı geçersiz, süresi dolmuş veya daha önce kullanılmış.";

/**
 * Tek kullanımlık token'ı ATOMİK olarak tüketir: koşullu UPDATE yalnızca bir kez başarılı olur,
 * aynı bağlantı iki sekmede aynı anda açılsa bile ikincisi reddedilir (kabul testi 05).
 */
export async function consumeToken(client: Db, raw: string, purpose: TokenPurpose) {
  if (!raw || raw.length > 100) throw errors.validation(INVALID);
  const tokenHash = hashToken(raw);
  const { count } = await client.authToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) throw errors.validation(INVALID);
  return client.authToken.findUniqueOrThrow({ where: { tokenHash } });
}

/** Tüketmeden doğrular (başvuru erişim oturumu gibi süre boyunca tekrar kullanılan token'lar için). */
export async function findActiveToken(client: Db, raw: string | undefined, purpose: TokenPurpose) {
  if (!raw || raw.length > 100) return null;
  const token = await client.authToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!token || token.purpose !== purpose || token.usedAt || token.expiresAt <= new Date()) return null;
  return token;
}

/** Erişim token'ını iptal eder (başvuru sahibi "çıkış"). */
export async function revokeToken(client: Db, raw: string): Promise<void> {
  await client.authToken.updateMany({ where: { tokenHash: hashToken(raw), usedAt: null }, data: { usedAt: new Date() } });
}
