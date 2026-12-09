import { beforeEach, describe, expect, it } from "vitest";
import {
  expireInvitations,
  inviteApplicant,
  publishDecisions,
  respondToInvitation,
} from "@/server/modules/applications/acceptance.service";
import { applySelection, recomputeScores, scoreApplication } from "@/server/modules/applications/evaluation.service";
import { retryEmail } from "@/server/modules/notifications/email-monitor.service";
import { activateAccount } from "@/server/modules/auth/auth.service";
import { processOutbox } from "@/server/email/worker";
import type { EmailTransport } from "@/server/email/transport";
import { apply, createEventFixture, db, resetDb, type Fixture } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function scoreAll(f: Fixture, scores: Array<[string, number]>) {
  const [exp, mot] = f.criteria;
  for (const [id, s] of scores) {
    await scoreApplication(f.organizer, f.eventId, id, { scores: { [exp!.id]: s, [mot!.id]: s } });
  }
  await recomputeScores(f.organizer, f.eventId);
}

const activationTokenFromOutbox = async (to: string) => {
  const mail = await db.emailOutbox.findFirstOrThrow({ where: { toEmail: to, templateKey: { in: ["invitation.accepted", "invitation.fromWaitlist"] } } });
  return decodeURIComponent(/aktivasyon\?token=([^\s]+)/.exec(mail.bodyText)![1]!);
};

describe("Kabul testi 02 — eşzamanlı kabul ve kontenjan", () => {
  it("1 koltuk için aynı anda gelen iki davetten yalnızca biri başarılı olur", async () => {
    const f = await createEventFixture({ programmerSeats: 1 });
    const a = await apply(f);
    const b = await apply(f);
    await db.application.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { status: "ACCEPTED" } });
    await db.event.update({ where: { id: f.eventId }, data: { decisionsPublishedAt: new Date() } });

    const results = await Promise.allSettled(
      [a.id, b.id].map((id) => db.$transaction((tx) => inviteApplicant(tx, f.eventId, id, { actorId: f.organizer.userId, fromWaitlist: false }))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: "CONFLICT", message: "Kontenjan dolu." });
    expect(await db.participationInvitation.count()).toBe(1);
  });
});

describe("Sonuçların açıklanması ve davet akışı", () => {
  it("asillere davet + aktivasyon, yedeklere ve reddedilenlere bilgi e-postası gider; karar sonrası puan değişmez", async () => {
    const f = await createEventFixture({ programmerSeats: 1, waitlist: 1 });
    const top = await apply(f);
    const mid = await apply(f);
    const low = await apply(f);
    await scoreAll(f, [[top.id, 9], [mid.id, 6], [low.id, 3]]);
    await applySelection(f.organizer, f.eventId);

    const result = await publishDecisions(f.organizer, f.eventId);
    expect(result).toEqual({ invited: 1, notified: 2 });

    const statuses = await db.application.findMany({ select: { id: true, status: true } });
    expect(Object.fromEntries(statuses.map((s) => [s.id, s.status]))).toEqual({ [top.id]: "ACCEPTED", [mid.id]: "WAITLISTED", [low.id]: "REJECTED" });
    const templates = (await db.emailOutbox.findMany({ where: { templateKey: { in: ["invitation.accepted", "application.waitlisted", "application.rejected"] } } })).map((m) => m.templateKey).sort();
    expect(templates).toEqual(["application.rejected", "application.waitlisted", "invitation.accepted"]);

    await expect(scoreAll(f, [[low.id, 10]])).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(publishDecisions(f.organizer, f.eventId)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("asil daveti reddederse yer en yüksek puanlı yedeğe otomatik geçer; onaylayan katılımcı olur", async () => {
    const f = await createEventFixture({ programmerSeats: 1, waitlist: 2 });
    const top = await apply(f);
    const second = await apply(f);
    const third = await apply(f);
    await scoreAll(f, [[top.id, 9], [second.id, 7], [third.id, 5]]);
    await applySelection(f.organizer, f.eventId);
    await publishDecisions(f.organizer, f.eventId);

    const topApp = await db.application.findUniqueOrThrow({ where: { id: top.id }, include: { invitation: true } });
    // Başkasının davetini yanıtlayamaz (sahiplik kontrolü).
    const secondUser = await db.user.create({ data: { email: "baska@ogr.balikesir.edu.tr", fullName: "Başka" } });
    await expect(respondToInvitation(secondUser.id, { invitationId: topApp.invitation!.id, accept: true })).rejects.toMatchObject({ code: "NOT_FOUND" });

    await respondToInvitation(topApp.userId!, { invitationId: topApp.invitation!.id, accept: false });
    const promoted = await db.participationInvitation.findFirstOrThrow({ where: { application: { id: second.id } } });
    expect(promoted).toMatchObject({ status: "PENDING", fromWaitlist: true });
    expect(await db.participationInvitation.count({ where: { application: { id: third.id } } })).toBe(0);

    const secondApp = await db.application.findUniqueOrThrow({ where: { id: second.id } });
    await respondToInvitation(secondApp.userId!, { invitationId: promoted.id, accept: true });
    const member = await db.eventMember.findFirstOrThrow({ where: { eventId: f.eventId, userId: secondApp.userId!, role: "PARTICIPANT" } });
    expect(member.category).toBe("PROGRAMMER");
    // Çift tıklama: ikinci yanıt reddedilir.
    await expect(respondToInvitation(secondApp.userId!, { invitationId: promoted.id, accept: true })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("süresi dolan davet düşer ve yerine yedek davet edilir", async () => {
    const f = await createEventFixture({ programmerSeats: 1, waitlist: 1 });
    const top = await apply(f);
    const next = await apply(f);
    await scoreAll(f, [[top.id, 9], [next.id, 5]]);
    await applySelection(f.organizer, f.eventId);
    await publishDecisions(f.organizer, f.eventId);

    await db.participationInvitation.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await expireInvitations()).toBe(1);
    const invitations = await db.participationInvitation.findMany({ include: { application: { select: { id: true } } } });
    expect(Object.fromEntries(invitations.map((i) => [i.application.id, i.status]))).toEqual({ [top.id]: "EXPIRED", [next.id]: "PENDING" });
  });
});

describe("Kabul testi 04 — e-posta servisi hatası", () => {
  it("SMTP hatası kabul kaydını geri almaz; e-posta tekrar denenir ve elle yeniden gönderilebilir", async () => {
    const f = await createEventFixture({ programmerSeats: 1, waitlist: 0 });
    const a = await apply(f);
    await scoreAll(f, [[a.id, 8]]);
    await applySelection(f.organizer, f.eventId);
    await publishDecisions(f.organizer, f.eventId);

    let calls = 0;
    const broken: EmailTransport = {
      async send() {
        calls++;
        throw new Error("connect ECONNREFUSED smtp://user:secret@mail.example.com");
      },
    };
    await db.emailOutbox.updateMany({ data: { maxAttempts: 2 } });
    await processOutbox({ transport: broken });

    expect(await db.participationInvitation.count({ where: { status: "PENDING" } })).toBe(1);
    const failedOnce = await db.emailOutbox.findFirstOrThrow({ where: { templateKey: { in: ["invitation.accepted", "invitation.fromWaitlist"] } } });
    expect(failedOnce.status).toBe("PENDING");
    expect(failedOnce.lastError).not.toContain("secret");

    await db.emailOutbox.updateMany({ data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await processOutbox({ transport: broken });
    const exhausted = await db.emailOutbox.findFirstOrThrow({ where: { templateKey: { in: ["invitation.accepted", "invitation.fromWaitlist"] } } });
    expect(exhausted.status).toBe("FAILED");
    expect(calls).toBeGreaterThanOrEqual(2);

    await retryEmail(f.organizer, f.eventId, exhausted.id);
    const sent: string[] = [];
    await processOutbox({ transport: { send: async (m) => void sent.push(m.to) } });
    expect(sent).toContain(a.email);
    expect((await db.emailOutbox.findUniqueOrThrow({ where: { id: exhausted.id } })).status).toBe("SENT");
  });
});

describe("Kabul testi 05 — aktivasyon bağlantısının tekrar kullanımı", () => {
  it("aktivasyon bağlantısı bir kez şifre belirler, ikinci kullanım reddedilir", async () => {
    const f = await createEventFixture({ programmerSeats: 1 });
    const a = await apply(f);
    await scoreAll(f, [[a.id, 8]]);
    await applySelection(f.organizer, f.eventId);
    await publishDecisions(f.organizer, f.eventId);

    const token = await activationTokenFromOutbox(a.email);
    const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };
    await activateAccount({ token, newPassword: "çok-güçlü-bir-parola-1", confirmPassword: "çok-güçlü-bir-parola-1" }, meta);
    const user = await db.user.findUniqueOrThrow({ where: { email: a.email } });
    expect(user.passwordHash).toBeTruthy();
    expect(user.emailVerifiedAt).toBeTruthy();

    await expect(
      activateAccount({ token, newPassword: "baska-guclu-parola-22", confirmPassword: "baska-guclu-parola-22" }, meta),
    ).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringMatching(/daha önce kullanılmış/) });
    const after = await db.user.findUniqueOrThrow({ where: { email: a.email } });
    expect(after.passwordHash).toBe(user.passwordHash);
  });
});
