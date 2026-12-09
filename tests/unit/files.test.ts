import { describe, expect, it } from "vitest";
import { sanitizeFileName, validateUpload } from "@/server/files";

const MB = 1024 * 1024;
const rules = { maxBytes: 10 * MB, allowed: ["pdf"] as const, field: "transcript" };
const pdf = (body: string, name = "transkript.pdf") => new File([`%PDF-1.7\n${body}\n%%EOF`], name, { type: "application/pdf" });

describe("dosya yükleme doğrulaması", () => {
  it("geçerli PDF'i kabul eder ve özet üretir", async () => {
    const result = await validateUpload(pdf("1 0 obj << /Type /Catalog >> endobj"), rules);
    expect(result.mimeType).toBe("application/pdf");
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("uzantısı .pdf olan ama içeriği PDF olmayan dosyayı reddeder", async () => {
    const fake = new File(["MZ\x90\x00 executable"], "transkript.pdf", { type: "application/pdf" });
    await expect(validateUpload(fake, rules)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it.each(["/JavaScript (app.alert(1))", "/JS (x)", "/Launch << /F (cmd.exe) >>", "/OpenAction 5 0 R", "/EmbeddedFile"])(
    "çalıştırılabilir içerikli PDF'i reddeder (kabul testi 19): %s",
    async (payload) => {
      await expect(validateUpload(pdf(`1 0 obj << ${payload} >> endobj`), rules)).rejects.toMatchObject({
        code: "VALIDATION",
        fieldErrors: { transcript: [expect.stringMatching(/güvenlik/)] },
      });
    },
  );

  it("boyut sınırını aşan ve boş dosyayı reddeder", async () => {
    await expect(validateUpload(pdf("x".repeat(10 * MB)), rules)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(validateUpload(new File([], "a.pdf"), rules)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("dosya adındaki yol ve kontrol karakterlerini temizler", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("C:\\x\\a<b>.pdf")).toBe("a_b_.pdf");
  });
});
