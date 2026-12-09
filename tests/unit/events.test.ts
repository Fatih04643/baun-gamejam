import { describe, expect, it } from "vitest";
import { checkStatusTransition } from "@/server/modules/events/events.rules";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { themeSchema } from "@/server/modules/events/events.schemas";
import { slugify } from "@/lib/slug";
import { safeRedirectPath } from "@/lib/format";

const ready = { applicationCount: 0, hasApplicationPhase: true, totalSeats: 24 };

describe("etkinlik durum geçişleri", () => {
  it("taslak, başvuru takvimi ve kontenjan varsa yayınlanır", () => {
    expect(checkStatusTransition("DRAFT", "PUBLISHED", ready)).toBeNull();
  });

  it("başvuru takvimi olmadan yayınlanamaz", () => {
    expect(checkStatusTransition("DRAFT", "PUBLISHED", { ...ready, hasApplicationPhase: false })).not.toBeNull();
  });

  it("taslak doğrudan arşivlenemez", () => {
    expect(checkStatusTransition("DRAFT", "ARCHIVED", ready)).not.toBeNull();
  });

  it("arşiv son durumdur", () => {
    expect(checkStatusTransition("ARCHIVED", "PUBLISHED", ready)).not.toBeNull();
    expect(checkStatusTransition("ARCHIVED", "DRAFT", ready)).not.toBeNull();
  });

  it("başvuru almış etkinlik taslağa geri alınamaz", () => {
    expect(checkStatusTransition("PUBLISHED", "DRAFT", { ...ready, applicationCount: 3 })).not.toBeNull();
  });
});

describe("etkinlik ayarları", () => {
  it("boş ayar varsayılanlarla doldurulur (2. ve 3. sınıf önceliği)", () => {
    const settings = parseEventSettings({});
    expect(settings.selection.priorityClassYears).toEqual([2, 3]);
    expect(settings.uploads.transcriptMaxMb).toBe(10);
  });

  it("transkript sınırı 10 MB'ı aşamaz", () => {
    expect(() => parseEventSettings({ uploads: { transcriptMaxMb: 50 } })).toThrow();
  });
});

describe("tema doğrulaması", () => {
  it("renk değerine CSS enjeksiyonu yapılamaz", () => {
    const result = themeSchema.safeParse({
      primaryColor: "red;background:url(//evil)",
      secondaryColor: "#000000",
      backgroundColor: "#000000",
      fontFamily: "Inter",
    });
    expect(result.success).toBe(false);
  });
});

describe("yardımcılar", () => {
  it("Türkçe karakterli adlardan kısa ad üretir", () => {
    expect(slugify("BAÜN Game Jam 2026 Güz")).toBe("baun-game-jam-2026-guz");
    expect(slugify("İleri Şeçğıöü")).toBe("ileri-secgiou");
  });

  it("açık yönlendirmeyi engeller", () => {
    expect(safeRedirectPath("/panel/x")).toBe("/panel/x");
    expect(safeRedirectPath("//evil.com")).toBe("/panel");
    expect(safeRedirectPath("https://evil.com")).toBe("/panel");
    expect(safeRedirectPath("/\\evil.com")).toBe("/panel");
  });
});
