import { beforeEach, describe, expect, it } from "vitest";
import { changeEventStatus, copyEvent, publishTheme, updateEvent } from "@/server/modules/events/events.service";
import { getEventReport } from "@/server/modules/reports/reports.service";
import { getBudgetReport } from "@/server/modules/organization/organization.service";
import { runRetention } from "@/server/retention";
import { createEventFixture, createUserActor, db, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

const THEME = { primaryColor: "#0F766E", secondaryColor: "#F59E0B", backgroundColor: "#0B1120", fontFamily: "Inter" as const };

describe("Kabul testi 07 — yetkisiz etkinliğe erişim", () => {
  it("bir etkinliğin organizatörü başka etkinliği yönetemez ve verisini okuyamaz", async () => {
    const a = await createEventFixture();
    const b = await createEventFixture();
    await expect(publishTheme(a.organizer, b.eventId, THEME)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateEvent(a.organizer, b.eventId, { name: "Ele geçirildi" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(changeEventStatus(a.organizer, b.eventId, { status: "ARCHIVED" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getEventReport(a.organizer, b.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getBudgetReport(a.organizer, b.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await db.event.findUniqueOrThrow({ where: { id: b.eventId } })).status).toBe("PUBLISHED");
  });
});

describe("Kabul testi 20 — yeni görsel tema eskiyi etkilemez", () => {
  it("yeni sürüm eklenir, eski sürüm aynen korunur; arşivlenmiş etkinliğin teması değiştirilemez", async () => {
    const f = await createEventFixture();
    const v1 = await publishTheme(f.organizer, f.eventId, THEME);
    const before = await db.eventTheme.findUniqueOrThrow({ where: { id: v1.themeId } });

    const v2 = await publishTheme(f.organizer, f.eventId, { ...THEME, primaryColor: "#DC2626", fontFamily: "Poppins" });
    expect(v2.version).toBe(v1.version + 1);
    expect(await db.eventTheme.findUniqueOrThrow({ where: { id: v1.themeId } })).toEqual(before);
    expect((await db.event.findUniqueOrThrow({ where: { id: f.eventId } })).activeThemeId).toBe(v2.themeId);

    // Yeni yıl etkinliği kopyalanıp yeni tema verildiğinde eski yılın aktif teması değişmez.
    const copy = await copyEvent(f.organizer, { sourceEventId: f.eventId, name: "Yeni Yıl Jam", year: 2027 });
    const copyId = copy.id;
    await publishTheme({ ...f.organizer, roles: [...f.organizer.roles, { eventId: copyId, role: "ORGANIZER", isActive: true }] }, copyId, { ...THEME, primaryColor: "#2563EB" });
    expect((await db.event.findUniqueOrThrow({ where: { id: f.eventId } })).activeThemeId).toBe(v2.themeId);

    await changeEventStatus(f.organizer, f.eventId, { status: "ARCHIVED" });
    await expect(publishTheme(f.organizer, f.eventId, THEME)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await db.eventTheme.count({ where: { eventId: f.eventId } })).toBe(2);
  });
});

describe("Veri saklama politikası", () => {
  it("yalnızca işlevini yitirmiş kayıtları siler; geçerli oturum ve bekleyen e-posta kalır", async () => {
    const u = await createUserActor();
    const now = new Date();
    const old = new Date(now.getTime() - 400 * 86_400_000);
    await db.session.createMany({
      data: [
        { id: "a".repeat(64), userId: u.userId, expiresAt: old },
        { id: "b".repeat(64), userId: u.userId, expiresAt: new Date(now.getTime() + 86_400_000) },
      ],
    });
    await db.emailOutbox.createMany({
      data: [
        { toEmail: "x@ogr.balikesir.edu.tr", templateKey: "t", subject: "s", bodyText: "eski", status: "SENT", sentAt: old },
        { toEmail: "y@ogr.balikesir.edu.tr", templateKey: "t", subject: "s", bodyText: "bekliyor", status: "PENDING" },
      ],
    });
    await db.notification.createMany({
      data: [
        { userId: u.userId, kind: "k", title: "okunmuş eski", readAt: old },
        { userId: u.userId, kind: "k", title: "okunmamış eski", createdAt: old },
      ],
    });

    const result = await runRetention(now);
    expect(result).toMatchObject({ sessions: 1, emails: 1, notifications: 1 });
    expect(await db.session.count()).toBe(1);
    expect((await db.emailOutbox.findMany()).map((e) => e.bodyText)).toEqual(["bekliyor"]);
    expect((await db.notification.findMany()).map((n) => n.title)).toEqual(["okunmamış eski"]);
  });
});
