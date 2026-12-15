/**
 * E2E veritabanını sıfırlar: veritabanı yoksa oluşturur, şemayı boşaltır, migrasyonları uygular ve
 * sentetik seed verisini yükler. Playwright webServer komutunun ilk adımıdır (sunucu açılmadan önce).
 */
import { execSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { Client } from "pg";
import { E2E_DATABASE_URL, E2E_DB_ADMIN_URL, E2E_ENV } from "./env";

async function main() {
  const dbName = new URL(E2E_DATABASE_URL).pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(dbName)) throw new Error("Geçersiz E2E veritabanı adı");

  const admin = new Client({ connectionString: E2E_DB_ADMIN_URL });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
  if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const db = new Client({ connectionString: E2E_DATABASE_URL });
  await db.connect();
  await db.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  await db.end();
  await rm(E2E_ENV.STORAGE_DIR!, { recursive: true, force: true });

  const env: NodeJS.ProcessEnv = { ...process.env, ...E2E_ENV, NODE_ENV: "development" };
  execSync("npx prisma migrate deploy", { stdio: "inherit", env });
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit", env });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
