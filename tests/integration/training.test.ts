import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/permissions";
import type { EventRole } from "@/generated/prisma/enums";
import { createTrainingSession, updateTrainingSession, cancelTrainingSession } from "@/server/modules/training/training.service";
import { addMaterial, askQuestion, answerQuestion, getMaterialFileForDownload, submitFeedback } from "@/server/modules/training/materials.service";
import { checkInWithQr, getAttendanceReport, getMyAttendance, issueQrCode, markAttendance, sendAttendanceWarnings } from "@/server/modules/training/attendance.service";
import {
  approveMinutes,
  approvePayout,
  correctPayout,
  exportPayoutsCsv,
  getPayout,
  listMyPayouts,
  markPayoutPaid,
  setFeeRate,
} from "@/server/modules/training/fees.service";
import { createEventFixture, createUserActor, db, pdfFile, resetDb, type Fixture } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function member(f: Fixture, role: EventRole, category?: "PROGRAMMER" | "DESIGNER"): Promise<Actor> {
  const actor = await createUserActor([{ eventId: f.eventId, role, isActive: true }]);
  await db.eventMember.create({ data: { eventId: f.eventId, userId: actor.userId, role, category: category ?? null } });
  return actor;
}

const minutes = (n: number) => n * 60_000;

/** Organizatör + eğitmen + yardımcı + iki katılımcı ve şu an süren bir eğitim. */
async function setup(opts: { startOffsetMin?: number; durationMin?: number } = {}) {
  const f = await createEventFixture();
  const instructor = await member(f, "INSTRUCTOR");
  const assistant = await member(f, "ASSISTANT_INSTRUCTOR");
  const p1 = await member(f, "PARTICIPANT", "PROGRAMMER");
  const p2 = await member(f, "PARTICIPANT", "DESIGNER");
  const startsAt = new Date(Date.now() + minutes(opts.startOffsetMin ?? -5));
  const endsAt = new Date(startsAt.getTime() + minutes(opts.durationMin ?? 120));
  const session = await createTrainingSession(f.organizer, f.eventId, {
    title: "Unity'ye giriş",
    description: "",
    location: "B201",
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    staff: [
      { userId: instructor.userId, role: "INSTRUCTOR" },
      { userId: assistant.userId, role: "ASSISTANT" },
    ],
  });
  return { f, instructor, assistant, p1, p2, session };
}

const codeOf = (url: string) => new URL(url).searchParams.get("k")!;

describe("Kabul testi 08 — süresi geçmiş QR kod", () => {
  it("süresi dolmuş kodla yoklama reddedilir, geçerli kodla alınır", async () => {
    const { f, instructor, p1, session } = await setup();
    const qr = await issueQrCode(instructor, f.eventId, session.id);
    // Kodun süresi dolmuş gibi: veritabanındaki son geçerlilik anını geçmişe çek.
    await db.attendanceQrCode.updateMany({ where: { sessionId: session.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(checkInWithQr(p1, codeOf(qr.url), "10.0.0.1")).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringContaining("süresi doldu") });
    expect(await db.attendanceRecord.count()).toBe(0);

    const fresh = await issueQrCode(instructor, f.eventId, session.id);
    await expect(checkInWithQr(p1, codeOf(fresh.url), "10.0.0.1")).resolves.toMatchObject({ status: "PRESENT" });
  });

  it("uydurma kod ve katılımcı olmayan kullanıcı reddedilir; kodun ham hali saklanmaz", async () => {
    const { f, instructor, session } = await setup();
    const qr = await issueQrCode(instructor, f.eventId, session.id);
    const stored = await db.attendanceQrCode.findFirstOrThrow({ where: { sessionId: session.id } });
    expect(stored.tokenHash).not.toBe(codeOf(qr.url));
    await expect(checkInWithQr(instructor, "uydurma-kod", "10.0.0.2")).rejects.toMatchObject({ code: "VALIDATION" });
    const outsider = await createUserActor();
    await expect(checkInWithQr(outsider, codeOf(qr.url), "10.0.0.3")).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Sistem yöneticisi tüm yetkilere sahip olsa da katılımcı yerine yoklama veremez.
    const admin = { ...(await createUserActor()), isSystemAdmin: true };
    await expect(checkInWithQr(admin, codeOf(qr.url), "10.0.0.5")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await db.attendanceRecord.count()).toBe(0);
  });

  it("eşikten sonra okutulan kod geç katılım olarak kaydedilir", async () => {
    const { f, instructor, p1, session } = await setup({ startOffsetMin: -30 });
    const qr = await issueQrCode(instructor, f.eventId, session.id);
    await expect(checkInWithQr(p1, codeOf(qr.url), "10.0.0.4")).resolves.toMatchObject({ status: "LATE" });
  });

  it("eğitim saatleri dışında QR üretilemez", async () => {
    const { f, instructor, session } = await setup({ startOffsetMin: 24 * 60 });
    await expect(issueQrCode(instructor, f.eventId, session.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Kabul testi 09 — mükerrer yoklama", () => {
  it("aynı oturum için ikinci yoklama (eşzamanlı dahil) reddedilir, tek kayıt kalır", async () => {
    const { f, instructor, p1, session } = await setup();
    const qr = await issueQrCode(instructor, f.eventId, session.id);
    const code = codeOf(qr.url);
    const results = await Promise.allSettled([checkInWithQr(p1, code, "10.0.1.1"), checkInWithQr(p1, code, "10.0.1.1"), checkInWithQr(p1, code, "10.0.1.1")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" });
    }
    expect(await db.attendanceRecord.count({ where: { sessionId: session.id, userId: p1.userId } })).toBe(1);

    // Manuel kayıt da ikinci bir satır oluşturmaz; var olanı değiştirmek gerekçe ister.
    await expect(markAttendance(instructor, f.eventId, session.id, { userId: p1.userId, status: "ABSENT" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await db.attendanceRecord.count({ where: { sessionId: session.id } })).toBe(1);
  });
});

describe("Yoklama değişiklik geçmişi ve devam oranı", () => {
  it("gerekçeli değişiklik geçmişe ve denetim kaydına yazılır", async () => {
    const { f, instructor, p1, session } = await setup();
    await markAttendance(instructor, f.eventId, session.id, { userId: p1.userId, status: "ABSENT" });
    await markAttendance(instructor, f.eventId, session.id, { userId: p1.userId, status: "EXCUSED", reason: "Sağlık raporu getirdi" });
    const record = await db.attendanceRecord.findFirstOrThrow({ where: { sessionId: session.id, userId: p1.userId }, include: { changes: { orderBy: { createdAt: "asc" } } } });
    expect(record.status).toBe("EXCUSED");
    expect(record.changes.map((c) => [c.fromStatus, c.toStatus])).toEqual([
      [null, "ABSENT"],
      ["ABSENT", "EXCUSED"],
    ]);
    expect(await db.auditLog.count({ where: { action: "attendance.changed", entityId: record.id } })).toBe(1);
  });

  it("katılımcı yoklama değiştiremez; görevli olmayan eğitmen de değiştiremez", async () => {
    const { f, p1, p2, session } = await setup();
    await expect(markAttendance(p1, f.eventId, session.id, { userId: p2.userId, status: "PRESENT" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const otherInstructor = await member(f, "INSTRUCTOR");
    await expect(markAttendance(otherInstructor, f.eventId, session.id, { userId: p2.userId, status: "PRESENT" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("devam oranı hesaplanır, koşulu karşılamayan tespit edilir ve uyarı bir kez gönderilir", async () => {
    const { f, instructor, p1, p2, session } = await setup();
    await markAttendance(instructor, f.eventId, session.id, { userId: p1.userId, status: "PRESENT" });
    const report = await getAttendanceReport(f.organizer, f.eventId);
    expect(report.rows.find((r) => r.userId === p1.userId)).toMatchObject({ ratePercent: 100, meetsRequirement: true });
    expect(report.rows.find((r) => r.userId === p2.userId)).toMatchObject({ ratePercent: 0, meetsRequirement: false });
    expect(report.failing).toBe(1);

    const mine = await getMyAttendance(p2, f.eventId);
    expect(mine.summary.meetsRequirement).toBe(false);
    await expect(getAttendanceReport(p1, f.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect((await sendAttendanceWarnings(f.organizer, f.eventId)).sent).toBe(1);
    expect((await sendAttendanceWarnings(f.organizer, f.eventId)).sent).toBe(0);
    expect(await db.emailOutbox.count({ where: { templateKey: "attendance.warning" } })).toBe(1);
  });
});

describe("Program değişikliği ve materyaller", () => {
  it("saat değişikliği ve iptal katılımcılara/görevlilere bildirilir", async () => {
    const { f, instructor, assistant, session } = await setup({ startOffsetMin: 24 * 60 });
    const newStart = new Date(session.startsAt.getTime() + minutes(60));
    await updateTrainingSession(f.organizer, f.eventId, session.id, {
      title: session.title,
      description: "",
      location: session.location,
      startsAt: newStart.toISOString(),
      endsAt: new Date(newStart.getTime() + minutes(90)).toISOString(),
      staff: [
        { userId: instructor.userId, role: "INSTRUCTOR" },
        { userId: assistant.userId, role: "ASSISTANT" },
      ],
    });
    const updated = await db.trainingSession.findUniqueOrThrow({ where: { id: session.id } });
    expect(updated.plannedMinutes).toBe(90);
    expect(await db.emailOutbox.count({ where: { templateKey: "training.changed" } })).toBe(4); // 2 katılımcı + 2 görevli

    await cancelTrainingSession(f.organizer, f.eventId, session.id, { reason: "Eğitmen rahatsızlandı" });
    expect(await db.emailOutbox.count({ where: { templateKey: "training.changed" } })).toBe(8);
  });

  it("materyali yalnızca görevli ekler; katılımcı indirir; etkinlik dışı kişi 404 alır", async () => {
    const { f, instructor, p1, session } = await setup();
    await expect(addMaterial(p1, f.eventId, session.id, { kind: "NOTE", title: "Not", body: "x" }, null)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(addMaterial(instructor, f.eventId, session.id, { kind: "LINK", title: "Kötü", url: "javascript:alert(1)" }, null)).rejects.toMatchObject({ code: "VALIDATION" });
    const material = await addMaterial(instructor, f.eventId, session.id, { kind: "FILE", title: "Slaytlar" }, pdfFile());
    await expect(getMaterialFileForDownload(p1, material.fileId!)).resolves.toMatchObject({ id: material.fileId });
    const outsider = await createUserActor();
    await expect(getMaterialFileForDownload(outsider, material.fileId!)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("katılımcı soru sorar, görevli cevaplar; değerlendirme yalnızca katılınan eğitime ve bir kez", async () => {
    const { f, instructor, p1, p2, session } = await setup();
    const q = await askQuestion(p1, f.eventId, session.id, { body: "Prefab nedir?" });
    await expect(answerQuestion(p2, f.eventId, session.id, q.id, { answer: "Bilmem" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await answerQuestion(instructor, f.eventId, session.id, q.id, { answer: "Şablon nesne." });

    await expect(submitFeedback(p1, f.eventId, session.id, { rating: 5 })).rejects.toMatchObject({ code: "CONFLICT" });
    await markAttendance(instructor, f.eventId, session.id, { userId: p1.userId, status: "PRESENT" });
    await submitFeedback(p1, f.eventId, session.id, { rating: 5, comment: "Harika" });
    await expect(submitFeedback(p1, f.eventId, session.id, { rating: 4 })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("Eğitmen ücretleri", () => {
  async function withPayout() {
    const ctx = await setup({ startOffsetMin: -120, durationMin: 90 });
    await setFeeRate(ctx.f.organizer, ctx.f.eventId, { role: "INSTRUCTOR", hourlyRate: 600 });
    await setFeeRate(ctx.f.organizer, ctx.f.eventId, { role: "ASSISTANT", hourlyRate: 300 });
    const payout = await approveMinutes(ctx.f.organizer, ctx.f.eventId, ctx.session.id, { staffUserId: ctx.instructor.userId, minutes: 90 });
    return { ...ctx, payout };
  }

  it("tutar onaylanan süreden hesaplanır; eğitmen ve yardımcı tarifeleri ayrıdır", async () => {
    const { f, assistant, session, payout } = await withPayout();
    expect(Number(payout.amount)).toBe(900);
    const ap = await approveMinutes(f.organizer, f.eventId, session.id, { staffUserId: assistant.userId, minutes: 90 });
    expect(Number(ap.amount)).toBe(450);
    await expect(approveMinutes(f.organizer, f.eventId, session.id, { staffUserId: assistant.userId, minutes: 60 })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("Kabul testi 16 — tarife değişince onaylı hakediş korunur, bekleyen yeniden hesaplanır", async () => {
    const { f, assistant, session, payout } = await withPayout();
    const pending = await approveMinutes(f.organizer, f.eventId, session.id, { staffUserId: assistant.userId, minutes: 60 });
    await approvePayout(f.organizer, f.eventId, payout.id);

    await setFeeRate(f.organizer, f.eventId, { role: "INSTRUCTOR", hourlyRate: 1000 });
    await setFeeRate(f.organizer, f.eventId, { role: "ASSISTANT", hourlyRate: 500 });

    const approved = await db.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(approved).toMatchObject({ status: "APPROVED" });
    expect(Number(approved.hourlyRate)).toBe(600);
    expect(Number(approved.amount)).toBe(900);

    const recalculated = await db.payout.findUniqueOrThrow({ where: { id: pending.id } });
    expect(Number(recalculated.hourlyRate)).toBe(500);
    expect(Number(recalculated.amount)).toBe(500);

    // Eski tarife silinmez, pasifleşir.
    expect(await db.feeRate.count({ where: { eventId: f.eventId, role: "INSTRUCTOR" } })).toBe(2);
    expect(await db.feeRate.count({ where: { eventId: f.eventId, role: "INSTRUCTOR", isActive: true } })).toBe(1);

    // Onaylı hakedişin düzeltmesi de kendi (eski) tarifesiyle hesaplanır.
    await correctPayout(f.organizer, f.eventId, payout.id, { minutes: 60, reason: "Eğitim erken bitti, yoklamaya göre." });
    expect(Number((await db.payout.findUniqueOrThrow({ where: { id: payout.id } })).amount)).toBe(600);
  });

  it("Kabul testi 17 — süre düzeltmesi gerekçe ister ve denetim kaydına yazılır; ödenmiş hakediş düzeltilemez", async () => {
    const { f, payout } = await withPayout();
    await expect(correctPayout(f.organizer, f.eventId, payout.id, { minutes: 80, reason: "" })).rejects.toMatchObject({ code: "VALIDATION" });

    await correctPayout(f.organizer, f.eventId, payout.id, { minutes: 80, reason: "Yoklama listesine göre 10 dk erken bitti." });
    const adjustments = await db.payoutAdjustment.findMany({ where: { payoutId: payout.id } });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]).toMatchObject({ fromMinutes: 90, toMinutes: 80, actorId: f.organizer.userId });
    expect(Number(adjustments[0]!.fromAmount)).toBe(900);
    expect(Number(adjustments[0]!.toAmount)).toBe(800);
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "fee.payoutCorrected", entityId: payout.id } });
    expect(audit.actorId).toBe(f.organizer.userId);
    expect(audit.metadata).toMatchObject({ fromMinutes: 90, toMinutes: 80 });

    await approvePayout(f.organizer, f.eventId, payout.id);
    await markPayoutPaid(f.organizer, f.eventId, payout.id, { paidAt: new Date().toISOString(), note: "Dekont 42" });
    await expect(correctPayout(f.organizer, f.eventId, payout.id, { minutes: 70, reason: "Geç fark edilen hata düzeltmesi" })).rejects.toMatchObject({ code: "CONFLICT" });
    const paid = await db.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(paid).toMatchObject({ status: "PAID", paymentNote: "Dekont 42", minutes: 80 });
  });

  it("Kabul testi 18 — eğitmen başka bir eğitmenin ücretini göremez", async () => {
    const { f, assistant, instructor, session, payout } = await withPayout();
    await approveMinutes(f.organizer, f.eventId, session.id, { staffUserId: assistant.userId, minutes: 90 });

    await expect(getPayout(assistant, f.eventId, payout.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getPayout(instructor, f.eventId, payout.id)).resolves.toMatchObject({ id: payout.id });

    const mine = await listMyPayouts(assistant, f.eventId);
    expect(mine.payouts.every((p) => p.userId === assistant.userId)).toBe(true);
    expect(mine.payouts).toHaveLength(1);

    await expect(exportPayoutsCsv(instructor, f.eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setFeeRate(instructor, f.eventId, { role: "INSTRUCTOR", hourlyRate: 5000 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(approvePayout(instructor, f.eventId, payout.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Başka etkinliğin organizatörü de bu etkinliğin hakedişine ulaşamaz.
    const other = await createEventFixture();
    await expect(getPayout(other.organizer, f.eventId, payout.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(approvePayout(other.organizer, other.eventId, payout.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("CSV raporu formül enjeksiyonuna karşı korunur ve toplam içerir", async () => {
    const { f, payout } = await withPayout();
    await approvePayout(f.organizer, f.eventId, payout.id);
    await markPayoutPaid(f.organizer, f.eventId, payout.id, { paidAt: new Date().toISOString(), note: "=HYPERLINK(\"x\")" });
    const csv = await exportPayoutsCsv(f.organizer, f.eventId);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toMatch(/TOPLAM.*900\.00/);
  });
});
