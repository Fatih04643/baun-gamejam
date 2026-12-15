import { expect, test } from "@playwright/test";
import { authFile } from "./env";
import { eventId, query } from "./db";

test.describe("ziyaretçi", () => {
  test("panel girişe yönlendirir; hatalı şifre genel bir hata verir", async ({ page }) => {
    await page.goto("/panel/bildirimler");
    await expect(page).toHaveURL(/\/giris/);
    await page.getByLabel("E-posta").fill("organizator@demo.balikesir.edu.tr");
    await page.getByLabel("Şifre").fill("yanlis-sifre-123");
    await page.getByRole("button", { name: "Giriş yap" }).click();
    // Hangi alanın yanlış olduğu söylenmez (kullanıcı adı numaralandırma koruması).
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/giris/);
  });

  test("API'ler oturumsuz veri vermez", async ({ request }) => {
    const id = await eventId("baun-game-jam-2026-guz");
    expect((await request.get(`/api/rapor/${id}?tur=basvuru&bicim=csv`)).status()).toBeGreaterThanOrEqual(400);
    const [file] = await query<{ id: string }>(`SELECT "transcriptFileId" AS id FROM "Application" LIMIT 1`);
    if (file) expect((await request.get(`/api/dosya/${file.id}`)).status()).toBe(404);
  });
});

test.describe("katılımcı", () => {
  test.use({ storageState: authFile("participant") });

  test("organizatör ekranları ve başka etkinliğin verisi 404 döner (IDOR)", async ({ page, request }) => {
    const id = await eventId("baun-game-jam-2026-guz");
    for (const path of [`/panel/etkinlik/${id}/raporlar`, `/panel/etkinlik/${id}/butce`, `/panel/etkinlik/${id}/belgeler`]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    expect((await request.get(`/api/rapor/${id}?tur=basvuru&bicim=csv`)).status()).toBe(404);
    const [file] = await query<{ id: string }>(`SELECT "transcriptFileId" AS id FROM "Application" LIMIT 1`);
    if (file) expect((await request.get(`/api/dosya/${file.id}`)).status()).toBe(404);
  });

  test("katılımcı kendi panelini görür", async ({ page }) => {
    await page.goto("/panel");
    await expect(page.getByRole("link", { name: "Belgelerim" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Yeni etkinlik" })).toHaveCount(0);
  });
});

test.describe("jüri", () => {
  test.use({ storageState: authFile("jury") });
  test("jüri bütçe ve raporlara erişemez", async ({ page }) => {
    const id = await eventId("baun-game-jam-2026-guz");
    expect((await page.goto(`/panel/etkinlik/${id}/butce`))?.status()).toBe(404);
  });
});
