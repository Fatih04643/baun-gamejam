import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { unzipSync, strFromU8 } from "fflate";
import type { Actor } from "@/server/auth/permissions";
import type { EventRole } from "@/generated/prisma/enums";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import {
  computeCandidates,
  getCertificatePdf,
  issueEligible,
  listMyCertificates,
  revokeCertificate,
  saveTemplate,
  verifyCertificate,
} from "@/server/modules/certificates/certificates.service";
import {
  listMyAnnouncements,
  markNotificationsRead,
  notifyUsers,
  publishDueAnnouncements,
  saveAnnouncement,
} from "@/server/modules/notifications/notifications.service";
import { runReminders } from "@/server/modules/notifications/reminders.service";
import { saveEmailTemplate } from "@/server/modules/notifications/email-templates.service";
import {
  canAccessMediaFile,
  getWall,
  listMedia,
  reportContent,
  uploadPhoto,
} from "@/server/modules/media/media.service";
import {
  allocateEquipment,
  assignTeamWorkspace,
  getBudgetReport,
  saveEquipment,
  saveSponsor,
  saveWorkspace,
} from "@/server/modules/organization/organization.service";
import { exportEventReport, getEventReport, getYearComparison } from "@/server/modules/reports/reports.service";
import { toXlsx } from "@/server/modules/reports/export";
import { getEventArchive, searchArchive } from "@/server/modules/archive/archive.service";
import { saveSettingsSection } from "@/server/modules/events/settings.service";
import { createEventFixture, createUserActor, db, resetDb, type Fixture } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function member(f: Fixture, role: EventRole, fullName = "Üye Kişi"): Promise<Actor> {
  const actor = await createUserActor([{ eventId: f.eventId, role, isActive: true }]);
  await db.user.update({ where: { id: actor.userId }, data: { fullName } });
  await db.eventMember.create({ data: { eventId: f.eventId, userId: actor.userId, role, category: role === "PARTICIPANT" ? "PROGRAMMER" : null } });
  return actor;
}

const admin = async (): Promise<Actor> => ({ ...(await createUserActor()), isSystemAdmin: true });

const TEMPLATE = { title: "Katılım Belgesi", body: "{ad}, {etkinlik} etkinliğine katılmıştır.", signatoryName: "Prof. Dr. Koordinatör", signatoryTitle: "Koordinatör", accentColor: "#0F766E" };

async function photoFile(opts: { name?: string; exif?: boolean } = {}) {
  let img = sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 50, b: 50 } } }).jpeg();
  if (opts.exif) img = img.withExif({ IFD0: { Copyright: "GIZLI-KONUM-VERISI", Artist: "Test" } });
  const buffer = await img.toBuffer();
  return new File([new Uint8Array(buffer)], opts.name ?? "foto.jpg", { type: "image/jpeg" });
}

// ───────────────────────────── Kabul testi 22 ─────────────────────────────

describe("Kabul testi 22 — iptal edilen belge geçersizdir", () => {
  it("belge doğrulanır, iptal sonrası geçersiz görünür ve sahibi indiremez", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT", "Ayşe Yılmaz");
    await saveTemplate(f.organizer, f.eventId, "PARTICIPANT", TEMPLATE);

    expect(await issueEligible(f.organizer, f.eventId, { kinds: ["PARTICIPANT"] })).toEqual({ issued: 1 });
    const [cert] = await listMyCertificates(student);
    expect(cert!.status).toBe("ISSUED");

    const valid = await verifyCertificate(cert!.number);
    expect(valid).toMatchObject({ valid: true, recipientName: "Ayşe Yılmaz" });
    const pdf = await getCertificatePdf(student, cert!.number);
    expect(pdf.buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    await revokeCertificate(f.organizer, f.eventId, cert!.id, { reason: "Devam kaydı hatalı girilmiş" });

    const revoked = await verifyCertificate(cert!.number);
    expect(revoked).toMatchObject({ valid: false, status: "REVOKED" });
    expect(revoked).not.toHaveProperty("revokeReason"); // gerekçe herkese açık doğrulamada gösterilmez
    await expect(getCertificatePdf(student, cert!.number)).rejects.toMatchObject({ code: "CONFLICT" });
    // Yönetici iptal damgalı kopyayı görebilir.
    expect((await getCertificatePdf(f.organizer, cert!.number)).buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    // İkinci kez iptal edilemez.
    await expect(revokeCertificate(f.organizer, f.eventId, cert!.id, { reason: "tekrar iptal" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("başkasının belgesi indirilemez, uydurma numara bulunamaz", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const other = await member(f, "PARTICIPANT");
    await saveTemplate(f.organizer, f.eventId, "PARTICIPANT", TEMPLATE);
    await issueEligible(f.organizer, f.eventId, { kinds: ["PARTICIPANT"] });
    const [cert] = await listMyCertificates(student);
    await expect(getCertificatePdf(other, cert!.number)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await verifyCertificate("BGJ-2026-AAAA-BBBB-CCCC")).toBeNull();
    expect(await verifyCertificate("'; DROP TABLE x; --")).toBeNull();
  });

  it("tekrar ve eşzamanlı düzenleme ikinci geçerli belge üretmez; iptal sonrası yeniden düzenlenebilir", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    await saveTemplate(f.organizer, f.eventId, "PARTICIPANT", TEMPLATE);
    await Promise.all([1, 2, 3].map(() => issueEligible(f.organizer, f.eventId, { kinds: ["PARTICIPANT"] })));
    expect(await db.certificate.count({ where: { userId: student.userId, status: "ISSUED" } })).toBe(1);

    const [cert] = await listMyCertificates(student);
    await revokeCertificate(f.organizer, f.eventId, cert!.id, { reason: "Yeniden düzenlenecek" });
    await issueEligible(f.organizer, f.eventId, { kinds: ["PARTICIPANT"] });
    const all = await listMyCertificates(student);
    expect(all.map((c) => c.status).sort()).toEqual(["ISSUED", "REVOKED"]);
    expect(new Set(all.map((c) => c.number)).size).toBe(2);
  });

  it("veritabanı da ikinci geçerli belgeyi reddeder (kısmi benzersiz indeks)", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const base = { eventId: f.eventId, userId: student.userId, kind: "PARTICIPANT" as const, recipientName: "X", title: "T", body: "B", signatoryName: "S", signatoryTitle: "K", accentColor: "#000000" };
    await db.certificate.create({ data: { ...base, number: "BGJ-2026-2222-2222-2222" } });
    await expect(db.certificate.create({ data: { ...base, number: "BGJ-2026-3333-3333-3333" } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("devam koşulunu sağlamayan katılımcıya belge düzenlenmez; şablon değişikliği eski belgeyi değiştirmez", async () => {
    const f = await createEventFixture();
    const good = await member(f, "PARTICIPANT", "Devamlı");
    const bad = await member(f, "PARTICIPANT", "Devamsız");
    const session = await db.trainingSession.create({
      data: { eventId: f.eventId, title: "Unity 101", description: "", location: "Lab", startsAt: new Date(Date.now() - 3 * 3_600_000), endsAt: new Date(Date.now() - 3_600_000), plannedMinutes: 120 },
    });
    await db.attendanceRecord.create({ data: { sessionId: session.id, userId: good.userId, status: "PRESENT", method: "MANUAL" } });
    await saveTemplate(f.organizer, f.eventId, "PARTICIPANT", TEMPLATE);

    const candidates = await computeCandidates(f.organizer, f.eventId);
    expect(candidates.find((c) => c.userId === bad.userId)).toMatchObject({ eligible: false });
    await issueEligible(f.organizer, f.eventId, { kinds: ["PARTICIPANT"] });
    expect(await db.certificate.count({ where: { userId: bad.userId } })).toBe(0);

    const [cert] = await listMyCertificates(good);
    await saveTemplate(f.organizer, f.eventId, "PARTICIPANT", { ...TEMPLATE, body: "{ad} yeni metin." });
    const after = await db.certificate.findUniqueOrThrow({ where: { id: cert!.id } });
    expect(after.body).toContain("etkinliğine katılmıştır");
  });

  it("katılımcı belge yönetemez", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    await expect(issueEligible(student, f.eventId, { kinds: ["PARTICIPANT"] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(saveTemplate(student, f.eventId, "PARTICIPANT", TEMPLATE)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

// ───────────────────────────── Duyuru ve bildirim ─────────────────────────────

describe("Duyuru ve bildirim", () => {
  it("rol hedefli duyuru yalnızca o role ulaşır; planlanan duyuru zamanında yayınlanır", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const jury = await member(f, "JURY");

    await saveAnnouncement(f.organizer, f.eventId, null, { title: "Yoklama hatırlatması", body: "Yarın 09:00'da yoklama alınacak.", audience: ["PARTICIPANT"] });
    expect(await db.notification.count({ where: { userId: student.userId } })).toBe(1);
    expect(await db.notification.count({ where: { userId: jury.userId } })).toBe(0);
    expect((await listMyAnnouncements(student)).map((a) => a.title)).toEqual(["Yoklama hatırlatması"]);
    expect(await listMyAnnouncements(jury)).toEqual([]);

    const future = new Date(Date.now() + 3_600_000).toISOString();
    await saveAnnouncement(f.organizer, f.eventId, null, { title: "Jüri toplantısı", body: "Jüri toplantısı salonda yapılacak.", audience: ["JURY"], publishAt: future });
    expect(await listMyAnnouncements(jury)).toEqual([]);
    // Aynı anda iki işçi çalışsa bile duyuru bir kez dağıtılır.
    const later = new Date(Date.now() + 2 * 3_600_000);
    await Promise.all([publishDueAnnouncements(later), publishDueAnnouncements(later)]);
    expect(await db.notification.count({ where: { userId: jury.userId } })).toBe(1);
  });

  it("yayınlanmış duyuru değiştirilemez; katılımcı duyuru yapamaz", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const a = await saveAnnouncement(f.organizer, f.eventId, null, { title: "Duyuru başlığı", body: "Bu bir duyuru metnidir." });
    await expect(saveAnnouncement(f.organizer, f.eventId, a.id, { title: "Değişti", body: "Değiştirilmiş duyuru metni." })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(saveAnnouncement(student, f.eventId, null, { title: "Sahte duyuru", body: "Yetkisiz duyuru metni." })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("aynı dedupeKey ikinci bildirim ve e-posta üretmez; başkasının bildirimi okunamaz", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const other = await member(f, "PARTICIPANT");
    const email = () => emailTemplates.reminder({ eventName: "X", fullName: "Y", topic: "training", message: "m", link: "l" });
    const input = { eventId: f.eventId, kind: "test", title: "Hatırlatma", dedupeKey: "k1", email };
    expect(await notifyUsers(db, [student.userId], input)).toBe(1);
    expect(await notifyUsers(db, [student.userId], input)).toBe(0);
    expect(await db.emailOutbox.count({ where: { templateKey: "reminder.training" } })).toBe(1);

    const n = await db.notification.findFirstOrThrow({ where: { userId: student.userId } });
    await expect(markNotificationsRead(other, n.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await markNotificationsRead(student, n.id)).toEqual({ updated: 1 });
  });

  it("oyun teslimi hatırlatması kesinleştirmeyen takıma bir kez gider", async () => {
    const f = await createEventFixture();
    const a = await member(f, "PARTICIPANT");
    const team = await db.team.create({ data: { eventId: f.eventId, number: 1, name: "Takım" } });
    await db.teamMember.create({ data: { eventId: f.eventId, teamId: team.id, userId: a.userId, category: "PROGRAMMER" } });
    await db.gameJam.create({ data: { eventId: f.eventId, themeRevealAt: new Date(Date.now() - 2 * 3_600_000), startsAt: new Date(Date.now() - 3_600_000), endsAt: new Date(Date.now() + 2 * 3_600_000) } });
    await runReminders();
    await runReminders();
    expect(await db.notification.count({ where: { userId: a.userId, kind: "reminder.submission" } })).toBe(1);
  });

  it("e-posta şablonu yalnızca sistem yöneticisince düzenlenir ve kuyruğa geçersiz kılınmış metinle yazılır", async () => {
    const f = await createEventFixture();
    await expect(saveEmailTemplate(f.organizer, "jury.resultsPublished", { subject: "x x x", body: "yeterince uzun metin" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const sys = await admin();
    await expect(saveEmailTemplate(sys, "jury.resultsPublished", { subject: "Sonuç {{gizli}}", body: "Metin {{eventName}} burada" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(saveEmailTemplate(sys, "jury.resultsPublished", { subject: "Konu\r\nBcc: x@y.z", body: "Metin {{eventName}} burada" })).rejects.toMatchObject({ code: "VALIDATION" });
    await saveEmailTemplate(sys, "jury.resultsPublished", { subject: "🏆 {{eventName}} kazananları", body: "Sonuçlar: {{link}}", isActive: true });

    await enqueueEmail(db, { to: "a@ogr.balikesir.edu.tr", content: emailTemplates.resultsPublished({ eventName: "Jam 2026", link: "https://x/y" }) });
    const mail = await db.emailOutbox.findFirstOrThrow({ where: { templateKey: "jury.resultsPublished" } });
    expect(mail.subject).toBe("🏆 Jam 2026 kazananları");
    expect(mail.bodyText).toBe("Sonuçlar: https://x/y");
  });
});

// ───────────────────────────── Medya ─────────────────────────────

describe("Medya ve sosyal paylaşım", () => {
  it("fotoğraf WebP'ye yeniden kodlanır ve EXIF silinir; etkinliğe özel içerik dışarıya kapalıdır", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const outsider = await createUserActor();
    const item = await uploadPhoto(student, f.eventId, { caption: "Kod başında", visibility: "EVENT" }, await photoFile({ exif: true }));
    const saved = await db.mediaItem.findUniqueOrThrow({ where: { id: item.id }, include: { file: true } });
    expect(saved.file!.mimeType).toBe("image/webp");
    const { getObject } = await import("@/server/storage");
    const meta = await sharp(await getObject(saved.file!.storageKey)).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();

    expect(await canAccessMediaFile(student, saved.fileId!)).toBe(true);
    expect(await canAccessMediaFile(outsider, saved.fileId!)).toBe(false);
    expect(await canAccessMediaFile(null, saved.fileId!)).toBe(false);
    expect((await listMedia(null, f.eventId)).items).toHaveLength(0);
    expect((await getWall(f.slug)).items).toHaveLength(0);
  });

  it("görsel olmayan dosya ve etkinlik dışı etiket reddedilir", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    const outsider = await createUserActor();
    const fake = new File(["<script>alert(1)</script>"], "foto.jpg", { type: "image/jpeg" });
    await expect(uploadPhoto(student, f.eventId, {}, fake)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(uploadPhoto(student, f.eventId, { tagUserIds: [outsider.userId] }, await photoFile())).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(uploadPhoto(outsider, f.eventId, {}, await photoFile())).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("bildirim eşiğinde içerik otomatik gizlenir; aynı kişi iki kez bildiremez", async () => {
    const f = await createEventFixture();
    await saveSettingsSection(f.organizer, f.eventId, "media", { photoMaxMb: 10, autoHideReports: 2, participantsCanPostPublic: true });
    const author = await member(f, "PARTICIPANT");
    const r1 = await member(f, "PARTICIPANT");
    const r2 = await member(f, "PARTICIPANT");
    const item = await uploadPhoto(author, f.eventId, { visibility: "PUBLIC" }, await photoFile());
    expect((await getWall(f.slug)).items).toHaveLength(1);

    expect(await reportContent(r1, f.eventId, item.id, { reason: "Uygunsuz içerik" })).toEqual({ autoHidden: false });
    await expect(reportContent(r1, f.eventId, item.id, { reason: "Tekrar bildiriyorum" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await reportContent(r2, f.eventId, item.id, { reason: "Kişisel veri içeriyor" })).toEqual({ autoHidden: true });

    expect((await getWall(f.slug)).items).toHaveLength(0);
    // Gizli içerik başkasına görünmez, yükleyen ve moderatör görür.
    expect((await listMedia(r1, f.eventId)).items).toHaveLength(0);
    expect((await listMedia(author, f.eventId)).items).toHaveLength(1);
    expect((await listMedia(f.organizer, f.eventId)).items).toHaveLength(1);
  });
});

// ───────────────────────────── Sponsor, bütçe, envanter ─────────────────────────────

describe("Sponsor, bütçe ve kaynaklar", () => {
  it("eşzamanlı ekipman tahsisi stoku aşmaz", async () => {
    const f = await createEventFixture();
    const p1 = await member(f, "PARTICIPANT");
    const p2 = await member(f, "PARTICIPANT");
    const eq = await saveEquipment(f.organizer, f.eventId, null, { name: "Dizüstü", kind: "Bilgisayar", quantity: 1 });
    const results = await Promise.allSettled([p1, p2].map((p) => allocateEquipment(f.organizer, f.eventId, { equipmentId: eq.id, userId: p.userId, quantity: 1 })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.equipmentAllocation.count({ where: { equipmentId: eq.id, returnedAt: null } })).toBe(1);
    await expect(saveEquipment(f.organizer, f.eventId, eq.id, { name: "Dizüstü", kind: "Bilgisayar", quantity: 0 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("çalışma alanı kapasitesi aşılamaz", async () => {
    const f = await createEventFixture();
    const team = await db.team.create({ data: { eventId: f.eventId, number: 1, name: "A" } });
    for (let i = 0; i < 3; i++) {
      const p = await member(f, "PARTICIPANT");
      await db.teamMember.create({ data: { eventId: f.eventId, teamId: team.id, userId: p.userId, category: "PROGRAMMER" } });
    }
    const small = await saveWorkspace(f.organizer, f.eventId, null, { name: "Küçük oda", capacity: 2 });
    const big = await saveWorkspace(f.organizer, f.eventId, null, { name: "Lab", capacity: 10 });
    await expect(assignTeamWorkspace(f.organizer, f.eventId, team.id, small.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await assignTeamWorkspace(f.organizer, f.eventId, team.id, big.id);
    await expect(saveWorkspace(f.organizer, f.eventId, big.id, { name: "Lab", capacity: 2 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("nakdi sponsorluk ve eğitmen hakedişleri bütçeye otomatik yansır", async () => {
    const f = await createEventFixture();
    await saveSponsor(f.organizer, f.eventId, null, { name: "Yerel Yazılım A.Ş.", category: "Ana sponsor", supportType: "CASH", cashAmount: 10000 }, null);
    await saveSponsor(f.organizer, f.eventId, null, { name: "Kırtasiye", category: "Destekçi", supportType: "IN_KIND", inKindDescription: "Defter ve kalem", inKindValue: 500 }, null);
    const teacher = await member(f, "INSTRUCTOR");
    const session = await db.trainingSession.create({ data: { eventId: f.eventId, title: "Godot", description: "", location: "Lab", startsAt: new Date(Date.now() - 7_200_000), endsAt: new Date(Date.now() - 3_600_000), plannedMinutes: 60 } });
    const staff = await db.trainingStaff.create({ data: { sessionId: session.id, userId: teacher.userId, role: "INSTRUCTOR" } });
    await db.payout.create({ data: { eventId: f.eventId, staffId: staff.id, userId: teacher.userId, minutes: 60, hourlyRate: 1500, amount: 1500, status: "APPROVED" } });

    const report = await getBudgetReport(f.organizer, f.eventId);
    expect(report.totals).toMatchObject({ income: 10000, expense: 1500, balance: 8500, inKindValue: 500, instructorCommitted: 1500 });
    const student = await member(f, "PARTICIPANT");
    await expect(getBudgetReport(student, f.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

// ───────────────────────────── Raporlar ve arşiv ─────────────────────────────

describe("Raporlar ve arşiv", () => {
  it("rapor yalnızca organizatöre açıktır; dışa aktarım denetime yazılır ve kişisel veri içermez", async () => {
    const f = await createEventFixture();
    const student = await member(f, "PARTICIPANT");
    await expect(getEventReport(student, f.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const out = await exportEventReport(f.organizer, f.eventId, "tumu", "xlsx", {});
    const xlsx = unzipSync(new Uint8Array(toXlsx(out.sheets)));
    expect(Object.keys(xlsx)).toContain("xl/workbook.xml");
    const text = Object.values(xlsx).map((b) => strFromU8(b)).join("");
    expect(text).not.toMatch(/@balikesir\.edu\.tr/);
    expect(await db.auditLog.count({ where: { action: "report.export", actorId: f.organizer.userId } })).toBe(1);

    const pdf = await exportEventReport(f.organizer, f.eventId, "basvuru", "pdf", {});
    expect(pdf.pdf!.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("yıllar arası karşılaştırma organizatörün etkinlikleriyle sınırlıdır", async () => {
    const a = await createEventFixture();
    await createEventFixture();
    expect((await getYearComparison(a.organizer)).map((r) => r.id)).toEqual([a.eventId]);
    expect(await getYearComparison(await admin())).toHaveLength(2);
  });

  it("arşiv taslakları göstermez ve kişisel veri yayımlamaz", async () => {
    const f = await createEventFixture();
    await member(f, "JURY", "Jüri Üyesi");
    await db.event.create({ data: { slug: "gizli-taslak", name: "Gizli Taslak", year: 2027, description: "taslak", status: "DRAFT" } });
    const list = await searchArchive({});
    expect(list.events.map((e) => e.slug)).not.toContain("gizli-taslak");
    expect((await searchArchive({ q: "Test Jam" })).total).toBe(1);

    const archive = await getEventArchive(f.eventId);
    expect(archive.people.jury).toEqual(["Jüri Üyesi"]);
    expect(JSON.stringify(archive)).not.toMatch(/@|studentNumber|phone|gpa/);
  });
});
