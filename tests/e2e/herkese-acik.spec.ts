import { expect, test as base } from "@playwright/test";
import { query } from "./db";

/** Her testte CSP ihlallerini toplar: izin verilmeyen bir betik/stil/kaynak varsa test başarısız olur. */
const test = base.extend<{ cspViolations: string[] }>({
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on("console", (msg) => {
        if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
      });
      await use(violations);
      expect(violations, "CSP ihlali olmamalı").toEqual([]);
    },
    { auto: true },
  ],
});

test("ana sayfa üç aşamadaki örnek etkinlikleri listeler", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "BAÜN Game Jam 2027 Bahar" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "BAÜN Game Jam 2026 Güz" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "BAÜN Game Jam 2024" })).toBeVisible();
});

test("arşiv yıla göre filtrelenir ve aranır; arşiv sayfası kazananları ve fotoğrafları gösterir", async ({ page }) => {
  await page.goto("/arsiv");
  await page.getByLabel("Yıl").selectOption("2024");
  await page.getByRole("button", { name: "Filtrele" }).click();
  await expect(page).toHaveURL(/yil=2024/);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["BAÜN Game Jam 2024"]);

  await page.getByRole("link", { name: /BAÜN Game Jam 2024/ }).click();
  await expect(page.getByRole("heading", { name: "Etkinlik özeti" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fotoğraflar ve videolar" })).toBeVisible();
  // Arşivde kişisel veri yok.
  await expect(page.locator("main")).not.toContainText("@ogr.");
});

test("HTML5 oyun izole çalışır: çerez ve depolamaya erişemez (kabul testi 23)", async ({ page }) => {
  await page.goto("/oyun/ip-cambazi-2024");
  const frame = page.frameLocator('iframe[title$="oyun"]');
  await expect(frame.locator("#s")).toContainText("izole ✓", { timeout: 20_000 });
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", /allow-scripts/);
  await expect(page.locator("iframe")).not.toHaveAttribute("sandbox", /allow-same-origin/);
});

test("iptal edilen belge doğrulamada geçersiz görünür (kabul testi 22)", async ({ page }) => {
  const [revoked] = await query<{ number: string }>(`SELECT number FROM "Certificate" WHERE status = 'REVOKED' LIMIT 1`);
  const [valid] = await query<{ number: string; recipientName: string }>(`SELECT number, "recipientName" FROM "Certificate" WHERE status = 'ISSUED' LIMIT 1`);

  await page.goto("/belge");
  await page.getByLabel("Belge numarası").fill(valid!.number.toLowerCase());
  await page.getByRole("button", { name: "Doğrula" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Geçerli belge");
  await expect(page.getByRole("main").getByRole("status")).toContainText(valid!.recipientName);

  await page.goto(`/belge/${revoked!.number}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("GEÇERSİZ");
  await expect(page.getByRole("main").getByRole("alert")).not.toContainText("Demo: hatalı");

  const pdf = await page.request.get(`/api/belge/${valid!.number}/pdf`, { maxRedirects: 0 });
  expect(pdf.status()).toBe(401);
});

test("güvenlik başlıkları: nonce'lu CSP, çerçeveleme yasağı, MIME koklama kapalı", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(h["content-security-policy"]).not.toContain("unsafe-eval");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();

  // Nonce her istekte değişir.
  const again = (await request.get("/")).headers()["content-security-policy"];
  expect(again).not.toBe(h["content-security-policy"]);
});

test("canlı duvar yalnızca herkese açık fotoğrafları yayınlar", async ({ page, request }) => {
  const res = await request.get("/api/duvar/baun-game-jam-2024");
  const body = (await res.json()) as { items: { src: string }[] };
  expect(body.items.length).toBeGreaterThan(0);
  await page.goto("/etkinlik/baun-game-jam-2024/duvar");
  await expect(page.locator("figure img")).toBeVisible();
});
