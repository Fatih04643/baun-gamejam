import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = ["/", "/arsiv", "/etkinlik/baun-game-jam-2024", "/etkinlik/baun-game-jam-2026-guz", "/etkinlik/baun-game-jam-2027-bahar", "/etkinlik/baun-game-jam-2027-bahar/basvuru", "/giris", "/belge"];

for (const scheme of ["light", "dark"] as const) {
  for (const path of PAGES) {
    test(`erişilebilirlik (${scheme}): ${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
    });
  }
}

test("giriş formu yalnızca klavyeyle kullanılabilir", async ({ page }) => {
  await page.goto("/giris");
  await page.getByLabel("E-posta").focus();
  await page.keyboard.type("organizator@demo.balikesir.edu.tr");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Şifre")).toBeFocused();
  await page.keyboard.type("yanlis-sifre-123");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});
