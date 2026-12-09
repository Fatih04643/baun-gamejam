import { hash, verify } from "@node-rs/argon2";
import { z } from "zod";

/**
 * Parolalar argon2id ile özetlenir (OWASP Password Storage Cheat Sheet önerilen asgari parametreler:
 * m=19 MiB, t=2, p=1). Kütüphanenin varsayılan algoritması argon2id'dir.
 */
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

/**
 * ASVS'ye uygun parola kuralı: en az 12 karakter, en çok 128; karakter türü zorlaması yok
 * (uzun parola cümleleri teşvik edilir).
 */
export const passwordSchema = z
  .string()
  .min(12, "Şifre en az 12 karakter olmalı.")
  .max(128, "Şifre en fazla 128 karakter olabilir.");

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Kullanıcı bulunamadığında da aynı maliyette doğrulama yapılır; böylece yanıt süresinden
 * hangi e-postaların kayıtlı olduğu anlaşılamaz (kullanıcı numaralandırma koruması).
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword("dummy-password-for-timing-equalization");
  await verifyPassword(await dummyHash, password);
  return false;
}
