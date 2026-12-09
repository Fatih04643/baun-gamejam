import { describe, expect, it } from "vitest";
import { hasEventPermission, hasGlobalPermission, type Actor } from "@/server/auth/permissions";

const EVENT_A = "00000000-0000-0000-0000-00000000000a";
const EVENT_B = "00000000-0000-0000-0000-00000000000b";

const actor = (overrides: Partial<Actor> = {}): Actor => ({
  userId: "u1",
  isSystemAdmin: false,
  roles: [],
  ...overrides,
});

describe("etkinlik bazlı yetki", () => {
  it("organizatör kendi etkinliğinde başvuruları görebilir", () => {
    const a = actor({ roles: [{ eventId: EVENT_A, role: "ORGANIZER", isActive: true }] });
    expect(hasEventPermission(a, EVENT_A, "application.viewTranscript")).toBe(true);
  });

  it("organizatör BAŞKA etkinliğin transkriptine erişemez (kabul testi 06–07)", () => {
    const a = actor({ roles: [{ eventId: EVENT_A, role: "ORGANIZER", isActive: true }] });
    expect(hasEventPermission(a, EVENT_B, "application.viewTranscript")).toBe(false);
  });

  it("jüri başvuru transkriptlerini göremez", () => {
    const a = actor({ roles: [{ eventId: EVENT_A, role: "JURY", isActive: true }] });
    expect(hasEventPermission(a, EVENT_A, "application.viewTranscript")).toBe(false);
  });

  it("pasifleştirilmiş üyeliğin yetkisi kalmaz (kabul testi 12)", () => {
    const a = actor({ roles: [{ eventId: EVENT_A, role: "ORGANIZER", isActive: false }] });
    expect(hasEventPermission(a, EVENT_A, "event.update")).toBe(false);
  });

  it("aynı kişi farklı etkinliklerde farklı rollere sahip olabilir", () => {
    const a = actor({
      roles: [
        { eventId: EVENT_A, role: "JURY", isActive: true },
        { eventId: EVENT_B, role: "ORGANIZER", isActive: true },
      ],
    });
    expect(hasEventPermission(a, EVENT_A, "event.update")).toBe(false);
    expect(hasEventPermission(a, EVENT_B, "event.update")).toBe(true);
  });

  it("sistem yöneticisi tüm etkinlik izinlerine ve global izinlere sahiptir", () => {
    const admin = actor({ isSystemAdmin: true });
    expect(hasEventPermission(admin, EVENT_B, "application.decide")).toBe(true);
    expect(hasGlobalPermission(admin, "event.create")).toBe(true);
  });

  it("organizatör global izinlere sahip değildir", () => {
    const a = actor({ roles: [{ eventId: EVENT_A, role: "ORGANIZER", isActive: true }] });
    expect(hasGlobalPermission(a, "event.create")).toBe(false);
  });
});
