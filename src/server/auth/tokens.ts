import { createHash, randomBytes } from "node:crypto";

/** Kriptografik olarak güvenli, URL'de kullanılabilir rastgele token (varsayılan 256 bit). */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Token'lar veritabanında yalnızca SHA-256 özeti olarak saklanır; sızıntıda geri kullanılamaz. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
