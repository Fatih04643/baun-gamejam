import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Entegrasyon testleri: gerçek PostgreSQL (gamejam_test) üzerinde servis katmanı.
 * Testler aynı veritabanını paylaştığı için dosyalar sırayla çalışır.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
      "next/headers": fileURLToPath(new URL("./tests/stubs/next-headers.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgresql://gamejam:gamejam_dev_pw@127.0.0.1:5432/gamejam_test",
      APP_URL: "http://localhost:3000",
      ALLOWED_EMAIL_DOMAINS: "ogr.balikesir.edu.tr,balikesir.edu.tr",
      STORAGE_DIR: path.join(tmpdir(), "baun-gamejam-test-storage"),
      BACKGROUND_JOBS: "off",
    },
  },
});
