import { defineConfig, devices } from "@playwright/test";
import { E2E_ENV, E2E_PORT, E2E_URL } from "./tests/e2e/env";

/**
 * Uçtan uca testler: üretim derlemesi (next build + next start) ayrı bir veritabanına karşı çalışır.
 * Rapor: playwright-report/ (HTML) ve test-results/e2e-sonuclari.json.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/e2e-sonuclari.json" }]],
  use: {
    baseURL: E2E_URL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "kurulum", testMatch: /auth\.setup\.ts/ },
    { name: "masaustu", use: { ...devices["Desktop Chrome"] }, dependencies: ["kurulum"], testIgnore: /mobil\.spec\.ts/ },
    { name: "mobil", use: { ...devices["Pixel 7"] }, dependencies: ["kurulum"], testMatch: /mobil\.spec\.ts/ },
  ],
  webServer: {
    command: `npx tsx tests/e2e/prepare.ts && npx next build && npx next start -p ${E2E_PORT}`,
    url: `${E2E_URL}/api/health`,
    env: E2E_ENV,
    reuseExistingServer: false,
    timeout: 600_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
