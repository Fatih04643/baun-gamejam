import { expect, test } from "@playwright/test";

for (const label of ["Organizatör", "Eğitmen", "Jüri", "Katılımcı"]) {
  test(`demo düğmesiyle şifresiz giriş: ${label}`, async ({ page }) => {
    await page.goto("/giris");
    await page.getByRole("region", { name: "Demo hesapla gir" }).getByRole("button", { name: new RegExp(`^${label}`) }).click();
    await expect(page).toHaveURL(/\/panel/);
  });
}

test("demo girişi listede olmayan bir hesabı (yönetici) kabul etmez", async ({ page }) => {
  await page.goto("/giris");
  const button = page.getByRole("button", { name: /^Organizatör/ });
  await button.evaluate((el: HTMLButtonElement) => { el.value = "admin"; });
  await button.click();
  await expect(page.getByText("Geçersiz demo hesabı.")).toBeVisible();
  await expect(page).toHaveURL(/\/giris/);
});
