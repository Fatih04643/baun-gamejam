import { expect, test } from "@playwright/test";
import { query } from "./db";

const PDF = Buffer.from("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF");

/** Mobil cihazda uçtan uca başvuru: e-posta doğrulama → form → transkript → gönderim (kabul testi 01 dahil). */
test("öğrenci telefonundan başvurur; aynı numarayla ikinci başvuru reddedilir", async ({ page, browser }) => {
  const stamp = Date.now().toString().slice(-8);
  const email = `e2e${stamp}@ogr.balikesir.edu.tr`;
  const studentNumber = `20${stamp}`;

  async function verifyAndOpenForm(p: typeof page, address: string) {
    await p.goto("/etkinlik/baun-game-jam-2027-bahar/basvuru");
    await p.getByLabel("Üniversite e-postanız").fill(address);
    await p.getByRole("button", { name: "Doğrulama bağlantısı gönder" }).click();
    await expect(p.getByRole("status")).toContainText("E-postanızı kontrol edin");

    let link: string | undefined;
    await expect(async () => {
      const [mail] = await query<{ bodyText: string }>(
        `SELECT "bodyText" FROM "EmailOutbox" WHERE "toEmail" = $1 AND "templateKey" = 'application.verifyEmail' ORDER BY "createdAt" DESC LIMIT 1`,
        [address],
      );
      link = mail?.bodyText.match(/https?:\/\/\S+\/basvuru\/dogrula\?token=\S+/)?.[0];
      expect(link).toBeTruthy();
    }).toPass();
    await p.goto(new URL(link!).pathname + new URL(link!).search);
    await p.getByRole("button", { name: "E-postamı doğrula ve devam et" }).click();
    await expect(p.getByRole("group", { name: "Kişisel ve akademik bilgiler" })).toBeVisible();
  }

  async function fillForm(p: typeof page) {
    await p.getByLabel("Ad soyad").fill("Deneme Öğrenci");
    await p.getByLabel("Öğrenci numarası").fill(studentNumber);
    await p.getByLabel("Cep telefonu").fill("0555 123 45 67");
    await p.getByLabel("Fakülte / yüksekokul").selectOption({ index: 1 });
    await p.getByLabel("Bölüm").selectOption({ index: 1 });
    await p.getByLabel("Sınıf").selectOption("2");
    await p.getByLabel("Genel not ortalaması (4'lük)").fill("3,10");
    await p.getByRole("radio", { name: "Programcı" }).check();
    await p.getByLabel(/Transkript/).setInputFiles({ name: "transkript.pdf", mimeType: "application/pdf", buffer: PDF });
    await p.getByRole("button", { name: "Başvuruyu gönder" }).click();
  }

  await verifyAndOpenForm(page, email);
  await fillForm(page);
  await expect(page.getByText("Başvurunuz kaydedildi")).toBeVisible();
  const [row] = await query<{ status: string }>(`SELECT status FROM "Application" WHERE email = $1`, [email]);
  expect(row?.status).toBeTruthy();

  // Başka bir e-postayla aynı öğrenci numarası: mükerrer başvuru engellenir.
  const other = await browser.newContext({ ...test.info().project.use });
  const p2 = await other.newPage();
  await verifyAndOpenForm(p2, `e2e${stamp}b@ogr.balikesir.edu.tr`);
  await fillForm(p2);
  await expect(p2.getByRole("alert").first()).toBeVisible();
  expect((await query(`SELECT 1 FROM "Application" WHERE "studentNumber" = $1`, [studentNumber])).length).toBe(1);
  await other.close();
});
