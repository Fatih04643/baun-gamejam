import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Uçtan uca test ortamı. Ayrı bir veritabanı (gamejam_e2e) ve depolama dizini kullanılır; her çalıştırmada
 * sıfırlanıp sentetik seed verisiyle doldurulur. Buradaki şifre ve anahtar YALNIZCA bu yerel test ortamına
 * aittir, gerçek bir hesapta kullanılmaz.
 */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DB_ADMIN_URL = process.env.E2E_DB_ADMIN_URL ?? "postgresql://gamejam:gamejam_dev_pw@127.0.0.1:5432/gamejam";
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://gamejam:gamejam_dev_pw@127.0.0.1:5432/gamejam_e2e";
export const E2E_PASSWORD = "E2e-Yerel-Test-Parolasi-2026";

export const E2E_ENV: Record<string, string> & { NODE_ENV: "production" } = {
  NODE_ENV: "production",
  DATABASE_URL: E2E_DATABASE_URL,
  APP_URL: E2E_URL,
  ALLOWED_EMAIL_DOMAINS: "ogr.balikesir.edu.tr,balikesir.edu.tr",
  STORAGE_DIR: path.join(tmpdir(), "baun-gamejam-e2e-storage"),
  SEED_ADMIN_EMAIL: "admin-e2e@balikesir.edu.tr",
  SEED_ADMIN_PASSWORD: E2E_PASSWORD,
  APP_SECRET: "e2e-yalnizca-yerel-test-anahtari-0123456789abcdef",
  BACKGROUND_JOBS: "on",
  DEMO_LOGIN: "1",
};

export const ACCOUNTS = {
  admin: E2E_ENV.SEED_ADMIN_EMAIL!,
  organizer: "organizator@demo.balikesir.edu.tr",
  instructor: "egitmen@demo.balikesir.edu.tr",
  jury: "juri@demo.balikesir.edu.tr",
  participant: "katilimci1@ogr.demo.balikesir.edu.tr",
} as const;

export const authFile = (role: keyof typeof ACCOUNTS) => path.join(__dirname, ".auth", `${role}.json`);
