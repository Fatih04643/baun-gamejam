import { describe, expect, it } from "vitest";
import { checkStatusTransition } from "@/server/modules/events/events.rules";
import { parseEventSettings } from "@/server/modules/events/event-settings";
import { themeSchema } from "@/server/modules/events/events.schemas";
import { slugify } from "@/lib/slug";
import { safeRedirectPath } from "@/lib/format";
import { describeEventStage } from "@/lib/event-stage";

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

describe("ana sayfa etkinlik aşaması", () => {
  const d = (s: string) => new Date(`${s}T12:00:00+03:00`);
  const phases = [
    { type: "APPLICATION" as const, startsAt: d("2026-10-01"), endsAt: d("2026-10-20") },
    { type: "TRAINING" as const, startsAt: d("2026-11-25"), endsAt: d("2026-12-20") },
    { type: "COMPETITION" as const, startsAt: d("2026-12-26"), endsAt: d("2026-12-28") },
    { type: "RESULTS" as const, startsAt: d("2027-01-05"), endsAt: d("2027-01-05") },
  ];

  it("süren aşamayı ve sıradakini gösterir; biten başvuru tarihini göstermez", () => {
    const s = describeEventStage("PUBLISHED", phases, d("2026-12-15"));
    expect(s).toMatchObject({ badge: "Eğitim kampı sürüyor", active: true });
    expect(s.current).toBe("Eğitim kampı: 25 Kasım 2026 – 20 Aralık 2026");
    expect(s.next).toBe("Sırada: Game Jam, 26 Aralık 2026 – 28 Aralık 2026");
  });

  it("iki aşama arasında sıradaki aşamayı, takvim başlamadan 'Yakında'yı gösterir", () => {
    expect(describeEventStage("PUBLISHED", phases, d("2026-11-01")).badge).toBe("Sırada: Eğitim kampı");
    expect(describeEventStage("PUBLISHED", phases, d("2026-09-01"))).toMatchObject({ badge: "Yakında", next: "Sırada: Başvuru, 1 Ekim 2026 – 20 Ekim 2026" });
  });

  it("başvuru açıkken 'Başvurular açık', takvim bitince ve arşivde 'Tamamlandı' der", () => {
    expect(describeEventStage("PUBLISHED", phases, d("2026-10-10")).badge).toBe("Başvurular açık");
    expect(describeEventStage("PUBLISHED", phases, d("2027-02-01"))).toMatchObject({ badge: "Tamamlandı", current: null, next: null });
    expect(describeEventStage("ARCHIVED", phases, d("2026-12-15")).badge).toBe("Tamamlandı");
  });

  it("tek günlük aşamada tarih tekrarlanmaz", () => {
    expect(describeEventStage("PUBLISHED", phases, d("2027-01-05")).current).toBe("Sonuçlar: 5 Ocak 2027");
  });
});
