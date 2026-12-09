import "server-only";
import { db } from "./db";
import { errors } from "./errors";

export interface RateLimitRule {
  /** Pencere başına izin verilen istek sayısı */
  limit: number;
  /** Pencere süresi (ms) */
  windowMs: number;
}

export const RATE_LIMITS = {
  loginPerIp: { limit: 20, windowMs: 15 * 60 * 1000 },
  loginPerEmail: { limit: 5, windowMs: 15 * 60 * 1000 },
  passwordChange: { limit: 5, windowMs: 15 * 60 * 1000 },
} satisfies Record<string, RateLimitRule>;

/**
 * Sabit pencereli sayaç; PostgreSQL üzerinde tek bir atomik UPSERT ile çalışır,
 * bu yüzden birden fazla uygulama örneği olsa bile tutarlıdır.
 * Sorgu parametreli olduğu için (tagged template) SQL enjeksiyonuna kapalıdır.
 */
export async function consumeRateLimit(key: string, rule: RateLimitRule): Promise<{ allowed: boolean; resetAt: Date }> {
  const resetAt = new Date(Date.now() + rule.windowMs);
  const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count", "resetAt"`;
  const row = rows[0]!;
  return { allowed: row.count <= rule.limit, resetAt: row.resetAt };
}

/** Sınır aşılmışsa RATE_LIMITED hatası fırlatır. */
export async function enforceRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  const { allowed } = await consumeRateLimit(key, rule);
  if (!allowed) throw errors.rateLimited();
}

/** Başarılı girişten sonra e-posta bazlı sayacı sıfırlar. */
export async function resetRateLimit(key: string): Promise<void> {
  await db.rateLimitBucket.deleteMany({ where: { key } });
}
