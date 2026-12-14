import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { hasEventPermission, hasGlobalPermission, type Actor } from "@/server/auth/permissions";
import {
  DEFAULT_CERTIFICATE_TEMPLATES,
  formatHours,
  generateCertificateNumber,
  isCertificateNumber,
  renderCertificateText,
  unknownPlaceholders,
} from "@/server/modules/certificates/certificates.rules";
import { toCsv, toXlsx } from "@/server/modules/reports/export";
import { EMAIL_TEMPLATE_CATALOG, emailTemplates, renderTemplate } from "@/server/email/templates";
import { parseEventSettings } from "@/server/modules/events/event-settings";

const EVENT = "00000000-0000-0000-0000-00000000000a";
const OTHER = "00000000-0000-0000-0000-00000000000b";
const as = (role: Actor["roles"][number]["role"], eventId = EVENT): Actor => ({ userId: "u", isSystemAdmin: false, roles: [{ eventId, role, isActive: true }] });

describe("Faz 5 yetkileri", () => {
  it("katılımcı medya paylaşır ama moderasyon, belge, bütçe ve rapor yetkisi yoktur", () => {
    const p = as("PARTICIPANT");
    expect(hasEventPermission(p, EVENT, "media.post")).toBe(true);
    for (const perm of ["media.moderate", "certificate.manage", "organization.manage", "report.view", "announcement.manage"] as const) {
      expect(hasEventPermission(p, EVENT, perm)).toBe(false);
    }
  });

  it("organizatörün yetkisi yalnızca kendi etkinliğindedir", () => {
    const o = as("ORGANIZER");
    expect(hasEventPermission(o, EVENT, "report.view")).toBe(true);
    expect(hasEventPermission(o, OTHER, "report.view")).toBe(false);
    expect(hasEventPermission(o, OTHER, "media.post")).toBe(false);
  });

  it("e-posta şablonu ve yıllar arası karşılaştırma yalnızca sistem yöneticisinde (global)", () => {
    expect(hasGlobalPermission(as("ORGANIZER"), "emailTemplate.manage")).toBe(false);
    expect(hasGlobalPermission({ userId: "a", isSystemAdmin: true, roles: [] }, "emailTemplate.manage")).toBe(true);
  });
});

describe("Belge kuralları", () => {
  it("numara biçimi doğrulanır ve tahmin edilemez alfabe kullanır", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const n = generateCertificateNumber(2026);
      expect(isCertificateNumber(n)).toBe(true);
      expect(n.slice("BGJ-2026-".length)).not.toMatch(/[01OIL]/);
      seen.add(n);
    }
    expect(seen.size).toBe(200);
    expect(isCertificateNumber("BGJ-2026-0000-0000-0000")).toBe(false);
    expect(isCertificateNumber("bgj-2026-abcd-efgh-jkmn")).toBe(false);
  });

  it("yer tutucular doldurulur, bilinmeyenler raporlanır", () => {
    expect(renderCertificateText("{ad} — {etkinlik} {yil}", { ad: "Ali", etkinlik: "Jam", yil: "2026" })).toBe("Ali — Jam 2026");
    expect(renderCertificateText("{saat} saat", {})).toBe(" saat");
    expect(unknownPlaceholders("{ad} {soyad} {xyz}")).toEqual(["soyad", "xyz"]);
    for (const t of Object.values(DEFAULT_CERTIFICATE_TEMPLATES)) expect(unknownPlaceholders(t.body)).toEqual([]);
  });

  it("saat biçimi", () => {
    expect(formatHours(120)).toBe("2");
    expect(formatHours(90)).toBe("1,5");
  });
});

describe("E-posta şablonları", () => {
  it("değişkenler şablon parametrelerinden üretilir ve katalogla uyumludur", () => {
    const content = emailTemplates.resultsPublished({ eventName: "Jam", link: "https://x" });
    expect(content.vars).toEqual({ eventName: "Jam", link: "https://x" });
    const entry = EMAIL_TEMPLATE_CATALOG.find((t) => t.key === content.templateKey)!;
    expect(Object.keys(content.vars!).every((v) => entry.vars.includes(v))).toBe(true);
  });

  it("yer tutucu doldurma bilinmeyen değişkeni boş bırakır, HTML üretmez", () => {
    expect(renderTemplate("Merhaba {{ fullName }}, {{yok}}!", { fullName: "<b>Ali</b>" })).toBe("Merhaba <b>Ali</b>, !");
  });
});

describe("Dışa aktarım", () => {
  const sheet = { name: "Test/[1]", columns: ["Ad", "Tutar"], rows: [["=HYPERLINK(\"x\")", 12.5], ["@SUM(A1)", null], ["Normal \"tırnak\"", 0]] };

  it("CSV formül enjeksiyonunu etkisizleştirir ve UTF-8 BOM ekler", () => {
    const csv = toCsv(sheet);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")",12.5`);
    expect(csv).toContain(`"'@SUM(A1)",""`);
    expect(csv).toContain(`"Normal ""tırnak""",0`);
  });

  it("XLSX geçerli bir paket üretir; formül hücresi içermez, sayfa adı temizlenir", () => {
    const files = unzipSync(new Uint8Array(toXlsx([sheet, { ...sheet, name: "Test/[1]" }])));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]));
    const sheetXml = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheetXml).not.toContain("<f>");
    expect(sheetXml).toContain("=HYPERLINK(&quot;x&quot;)");
    expect(sheetXml).toContain("<v>12.5</v>");
    const workbook = strFromU8(files["xl/workbook.xml"]!);
    // Yasak karakterler ([]/) temizlenir, aynı ad ikinci kez kullanılmaz.
    expect(workbook).toContain('name="Test  1"');
    expect(workbook).toContain('name="Test  1_2"');
  });
});

describe("Faz 5 ayarları", () => {
  it("eksik ayarlar varsayılanla doldurulur, geçersiz değer reddedilir", () => {
    const s = parseEventSettings({});
    expect(s.reminders.trainingHours).toBe(24);
    expect(s.media.autoHideReports).toBe(3);
    expect(s.certificates.requireAttendance).toBe(true);
    expect(() => parseEventSettings({ media: { photoMaxMb: 500 } })).toThrow();
  });
});
