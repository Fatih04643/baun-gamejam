import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, authFile, E2E_PASSWORD } from "./env";

/** Her rol için bir kez giriş yapılır; oturum çerezi dosyaya yazılır ve testler bunu yeniden kullanır. */
for (const role of ["organizer", "participant", "jury", "admin"] as const) {
  setup(`giriş: ${role}`, async ({ page }) => {
    await page.goto("/giris");
    await page.getByLabel("E-posta").fill(ACCOUNTS[role]);
    await page.getByLabel("Şifre").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page).toHaveURL(/\/panel/);
    await page.context().storageState({ path: authFile(role) });
  });
}
