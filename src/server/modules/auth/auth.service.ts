import "server-only";
import { db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { enforceRateLimit, RATE_LIMITS, resetRateLimit } from "@/server/rate-limit";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "@/server/auth/password";
import { createSession, destroyCurrentSession, revokeUserSessions, type SessionMeta } from "@/server/auth/session";
import type { CurrentSession } from "@/server/auth/session";
import { consumeToken, issueToken, TOKEN_TTL_MS } from "@/server/auth/one-time-tokens";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { getEnv } from "@/server/env";
import { changePasswordSchema, loginSchema, passwordResetRequestSchema, setPasswordSchema } from "./auth.schemas";

/** Hangi alanın hatalı olduğu söylenmez (kullanıcı numaralandırma koruması). */
const INVALID_CREDENTIALS = "E-posta veya şifre hatalı.";

export async function login(input: unknown, meta: SessionMeta & { ipAddress: string }) {
  const { email, password } = parseInput(loginSchema, input);

  // Hem IP hem hesap bazında hız sınırı: kaba kuvvet ve parola püskürtme saldırılarına karşı.
  await enforceRateLimit(`login:ip:${meta.ipAddress}`, RATE_LIMITS.loginPerIp);
  await enforceRateLimit(`login:email:${email}`, RATE_LIMITS.loginPerEmail);

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, isActive: true, mustChangePassword: true },
  });

  const valid = user?.passwordHash
    ? await verifyPassword(user.passwordHash, password)
    : await verifyAgainstDummy(password);

  if (!user || !valid || !user.isActive) {
    await writeAudit(db, {
      actorId: user?.id,
      action: "auth.loginFailed",
      entityType: "User",
      entityId: user?.id,
      metadata: { email, reason: !user ? "unknownEmail" : !valid ? "badPassword" : "inactive" },
      ipAddress: meta.ipAddress,
    });
    throw errors.validation(INVALID_CREDENTIALS);
  }

  await resetRateLimit(`login:email:${email}`);
  await createSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await writeAudit(db, {
    actorId: user.id,
    action: "auth.login",
    entityType: "User",
    entityId: user.id,
    ipAddress: meta.ipAddress,
  });

  return { mustChangePassword: user.mustChangePassword };
}

export async function logout(session: CurrentSession | null) {
  await destroyCurrentSession();
  if (session) {
    await writeAudit(db, { actorId: session.user.id, action: "auth.logout", entityType: "User", entityId: session.user.id });
  }
}

export async function changePassword(session: CurrentSession, input: unknown, ipAddress: string) {
  const data = parseInput(changePasswordSchema, input);
  await enforceRateLimit(`password-change:${session.user.id}`, RATE_LIMITS.passwordChange);

  const user = await db.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, data.currentPassword))) {
    throw errors.validation("Mevcut şifre hatalı.", { currentPassword: ["Mevcut şifre hatalı."] });
  }

  const passwordHash = await hashPassword(data.newPassword);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    await writeAudit(tx, {
      actorId: session.user.id,
      action: "auth.passwordChanged",
      entityType: "User",
      entityId: session.user.id,
      ipAddress,
    });
  });

  // Diğer cihazlardaki oturumlar kapatılır; mevcut oturum açık kalır.
  await revokeUserSessions(session.user.id, session.sessionId);
}

/**
 * Kabul sonrası hesap aktivasyonu: süreli ve TEK KULLANIMLIK bağlantı ile ilk şifre belirlenir
 * (kabul testi 05 — aynı bağlantı ikinci kez kullanılamaz).
 */
export async function activateAccount(input: unknown, meta: SessionMeta & { ipAddress: string }) {
  const data = parseInput(setPasswordSchema, input);
  const passwordHash = await hashPassword(data.newPassword);

  const userId = await db.$transaction(async (tx) => {
    const token = await consumeToken(tx, data.token, "ACCOUNT_ACTIVATION");
    if (!token.userId) throw errors.validation("Bağlantı geçersiz.");
    await tx.user.update({
      where: { id: token.userId },
      data: { passwordHash, mustChangePassword: false, emailVerifiedAt: new Date(), isActive: true },
    });
    await writeAudit(tx, {
      actorId: token.userId,
      action: "auth.accountActivated",
      entityType: "User",
      entityId: token.userId,
      ipAddress: meta.ipAddress,
    });
    return token.userId;
  });

  await createSession(userId, meta);
}

export async function requestPasswordReset(input: unknown, ipAddress: string) {
  const { email } = parseInput(passwordResetRequestSchema, input);
  await enforceRateLimit(`reset:ip:${ipAddress}`, RATE_LIMITS.loginPerIp);
  await enforceRateLimit(`reset:email:${email}`, RATE_LIMITS.loginPerEmail);

  const user = await db.user.findUnique({ where: { email }, select: { id: true, isActive: true, passwordHash: true } });
  // Hesap yoksa da aynı yanıt verilir (kullanıcı numaralandırma koruması).
  if (!user?.isActive || !user.passwordHash) return;

  await db.$transaction(async (tx) => {
    const raw = await issueToken(tx, { purpose: "PASSWORD_RESET", email, userId: user.id, ttlMs: TOKEN_TTL_MS.PASSWORD_RESET });
    await enqueueEmail(tx, {
      to: email,
      content: emailTemplates.passwordReset({
        link: `${getEnv().APP_URL}/sifre-sifirla?token=${encodeURIComponent(raw)}`,
        minutes: TOKEN_TTL_MS.PASSWORD_RESET / 60000,
      }),
    });
    await writeAudit(tx, { actorId: user.id, action: "auth.passwordResetRequested", entityType: "User", entityId: user.id, ipAddress });
  });
}

export async function resetPassword(input: unknown, ipAddress: string) {
  const data = parseInput(setPasswordSchema, input);
  const passwordHash = await hashPassword(data.newPassword);

  const userId = await db.$transaction(async (tx) => {
    const token = await consumeToken(tx, data.token, "PASSWORD_RESET");
    if (!token.userId) throw errors.validation("Bağlantı geçersiz.");
    await tx.user.update({ where: { id: token.userId }, data: { passwordHash, mustChangePassword: false } });
    await writeAudit(tx, { actorId: token.userId, action: "auth.passwordReset", entityType: "User", entityId: token.userId, ipAddress });
    return token.userId;
  });
  // Şifre sıfırlanınca TÜM oturumlar kapatılır (ele geçirilmiş oturum varsa düşer).
  await revokeUserSessions(userId);
}
