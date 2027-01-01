import { describe, expect, it } from "vitest";
import { demoCalendar } from "../../prisma/demo-dates";

describe("örnek veri takvimi", () => {
  it("yazıldığı günde tarihleri değiştirmez", () => {
    expect(demoCalendar(new Date("2026-12-10T12:00:00+03:00"))("2026-12-31T18:00:00").toISOString()).toBe("2026-12-31T15:00:00.000Z");
  });

  it("kurulum gününe tam gün kaydırır, saati korur", () => {
    expect(demoCalendar(new Date("2027-01-03T20:00:00+03:00"))("2026-12-10T09:00:00").toISOString()).toBe("2027-01-03T06:00:00.000Z");
  });

  it("gün sınırını İstanbul saatine göre belirler", () => {
    // 3 Ocak 00:30 İstanbul = 2 Ocak 21:30 UTC
    expect(demoCalendar(new Date("2027-01-03T00:30:00+03:00"))("2026-12-10T09:00:00").toISOString()).toBe("2027-01-03T06:00:00.000Z");
  });

  it("yarıda kalan kurulum sonraki gün tamamlanırsa ilk günün takvimini korur", () => {
    const first = demoCalendar(new Date("2027-01-02T12:00:00+03:00"));
    const retry = demoCalendar(new Date("2027-01-05T12:00:00+03:00"), first("2026-11-25T09:00:00"));
    expect(retry("2027-01-03T10:00:00")).toEqual(first("2027-01-03T10:00:00"));
  });
});
