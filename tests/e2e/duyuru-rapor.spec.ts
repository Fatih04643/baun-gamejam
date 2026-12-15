import { expect, test } from "@playwright/test";
import { authFile } from "./env";
import { eventId } from "./db";

test("organizatörün katılımcılara duyurusu bildirim olarak ulaşır", async ({ browser }) => {
  const id = await eventId("baun-game-jam-2026-guz");
  const title = `E2E duyuru ${Date.now()}`;

  const organizer = await browser.newContext({ storageState: authFile("organizer") });
  const op = await organizer.newPage();
  await op.goto(`/panel/etkinlik/${id}/duyurular`);
  await op.getByLabel("Başlık").fill(title);
  await op.getByLabel("Metin").fill("Yarın saat 09:00'da laboratuvarda buluşuyoruz.");
  await op.getByRole("checkbox", { name: "Katılımcı" }).check();
  await op.getByRole("button", { name: "Duyuruyu kaydet" }).click();
  await expect(op.getByText("Kaydedildi.")).toBeVisible();
  await organizer.close();

  const participant = await browser.newContext({ storageState: authFile("participant") });
  const pp = await participant.newPage();
  await pp.goto("/panel");
  await expect(pp.getByRole("link", { name: /Bildirimler, \d+ okunmamış/ })).toBeVisible();
  await pp.goto("/panel/bildirimler?filtre=okunmamis");
  const item = pp.getByRole("listitem").filter({ hasText: title });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Okundu" }).click();
  await expect(pp.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  await participant.close();

  // Jüri hedeflenmediği için görmez.
  const jury = await browser.newContext({ storageState: authFile("jury") });
  const jp = await jury.newPage();
  await jp.goto("/panel/bildirimler");
  await expect(jp.getByText(title)).toHaveCount(0);
  await jury.close();
});

test.describe("organizatör raporları", () => {
  test.use({ storageState: authFile("organizer") });

  test("rapor ekranı grafik/tablo gösterir; CSV ve Excel indirilir", async ({ page }) => {
    const id = await eventId("baun-game-jam-2026-guz");
    await page.goto(`/panel/etkinlik/${id}/raporlar`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const csv = await page.request.get(`/api/rapor/${id}?tur=butce&bicim=csv`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(csv.headers()["content-disposition"]).toContain("attachment");
    const text = await csv.text();
    expect(text).toContain("Örnek Yazılım A.Ş.");
    expect(text).not.toMatch(/@balikesir\.edu\.tr/);

    const xlsx = await page.request.get(`/api/rapor/${id}?tur=tumu&bicim=xlsx`);
    expect(xlsx.status()).toBe(200);
    expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
  });
});
