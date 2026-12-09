import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";
import { issueToken } from "@/server/auth/one-time-tokens";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import type { ParticipantCategory } from "@/generated/prisma/client";
import { parseEventSettings } from "../events/event-settings";
import { formatDate } from "@/lib/format";

/**
 * Kabul ve katılım onayı (madde 05).
 *
 * Kontenjan tutarlılığı (kabul testi 02): her davet, ilgili kategorinin EventQuota satırını
 * `SELECT … FOR UPDATE` ile kilitler, dolu koltukları (PENDING + CONFIRMED davet) sayar ve ancak yer
 * varsa davet oluşturur. Aynı anda gelen iki davet sıraya girer; ikincisi güncel sayıyı görür.
 *
 * E-posta dayanıklılığı (kabul testi 04): kabul e-postası aynı transaction içinde kuyruğa yazılır.
 * SMTP hatası kabul kaydını geri almaz; işçi tekrar dener, organizatör panelden yeniden gönderebilir.
 */

const ACTIVE_INVITATION = ["PENDING", "CONFIRMED"] as const;

async function lockQuota(tx: Db, eventId: string, category: ParticipantCategory) {
  await tx.$queryRaw`
    SELECT "id" FROM "EventQuota"
     WHERE "eventId" = ${eventId}::uuid AND "category" = ${category}::"ParticipantCategory"
     FOR UPDATE`;
  const quota = await tx.eventQuota.findUnique({ where: { eventId_category: { eventId, category } } });
  if (!quota) throw errors.conflict("Bu kategori için kontenjan tanımlı değil.");
  const taken = await tx.participationInvitation.count({
    where: { status: { in: [...ACTIVE_INVITATION] }, application: { eventId, category } },
  });
  return { seats: quota.seats, taken };
}

interface InviteOptions {
  actorId: string | null;
  fromWaitlist: boolean;
}

/** Tek bir adayı davet eder. Çağıran taraf transaction açmış olmalıdır. */
export async function inviteApplicant(tx: Db, eventId: string, applicationId: string, options: InviteOptions) {
  const app = await tx.application.findFirst({
    where: { id: applicationId, eventId },
    include: { invitation: true, event: { select: { name: true, settings: true } } },
  });
  if (!app) throw errors.notFound("Başvuru bulunamadı.");
  if (app.invitation) throw errors.conflict("Bu adaya zaten davet gönderilmiş.");
  if (!["ACCEPTED", "WAITLISTED"].includes(app.status)) throw errors.conflict("Yalnızca asil veya yedek adaylar davet edilebilir.");

  const { seats, taken } = await lockQuota(tx, eventId, app.category);
  if (taken >= seats) throw errors.conflict("Kontenjan dolu.");

  // Hesap: aynı e-postayla kullanıcı varsa bağlanır (ör. önceki yıl katılımcısı), yoksa şifresiz oluşturulur.
  let user = await tx.user.findUnique({ where: { email: app.email }, select: { id: true, passwordHash: true } });
  if (!user) {
    user = await tx.user.create({
      data: { email: app.email, fullName: app.fullName, phone: app.phone, emailVerifiedAt: app.emailVerifiedAt },
      select: { id: true, passwordHash: true },
    });
  }
  const profileOwner = await tx.studentProfile.findUnique({ where: { studentNumber: app.studentNumber }, select: { userId: true } });
  if (!profileOwner) {
    await tx.studentProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, studentNumber: app.studentNumber, facultyId: app.facultyId, departmentId: app.departmentId },
      update: { facultyId: app.facultyId, departmentId: app.departmentId },
    });
  }

  const settings = parseEventSettings(app.event.settings);
  const expiresAt = new Date(Date.now() + settings.invitation.responseDays * 24 * 60 * 60 * 1000);

  await tx.application.update({ where: { id: app.id }, data: { userId: user.id, status: "ACCEPTED" } });
  const invitation = await tx.participationInvitation.create({
    data: { applicationId: app.id, expiresAt, fromWaitlist: options.fromWaitlist },
  });

  const env = getEnv();
  // Şifresi olmayan hesaplar için süreli, tek kullanımlık aktivasyon bağlantısı (geçici şifre yerine).
  const activationLink = user.passwordHash
    ? null
    : `${env.APP_URL}/hesap/aktivasyon?token=${encodeURIComponent(
        await issueToken(tx, { purpose: "ACCOUNT_ACTIVATION", email: app.email, userId: user.id, expiresAt }),
      )}`;

  await enqueueEmail(tx, {
    to: app.email,
    eventId,
    entityType: "ParticipationInvitation",
    entityId: invitation.id,
    content: emailTemplates.accepted({
      eventName: app.event.name,
      fullName: app.fullName,
      deadline: formatDate(expiresAt),
      activationLink,
      loginLink: `${env.APP_URL}/giris`,
      fromWaitlist: options.fromWaitlist,
    }),
  });
  await writeAudit(tx, {
    actorId: options.actorId,
    eventId,
    action: "invitation.created",
    entityType: "ParticipationInvitation",
    entityId: invitation.id,
    metadata: { applicationId: app.id, fromWaitlist: options.fromWaitlist, seats, takenBefore: taken },
  });
  return invitation;
}

/**
 * Boşalan koltuğu, ilgili kategorinin en yüksek puanlı, henüz davet edilmemiş yedek adayına aktarır.
 * Yer yoksa veya yedek kalmadıysa hiçbir şey yapmaz.
 */
export async function promoteFromWaitlist(tx: Db, eventId: string, category: ParticipantCategory, actorId: string | null) {
  const { seats, taken } = await lockQuota(tx, eventId, category);
  if (taken >= seats) return null;
  const next = await tx.application.findFirst({
    where: { eventId, category, status: "WAITLISTED", invitation: null },
    orderBy: [{ computedScore: { sort: "desc", nulls: "last" } }, { submittedAt: "asc" }],
    select: { id: true },
  });
  if (!next) return null;
  return inviteApplicant(tx, eventId, next.id, { actorId, fromWaitlist: true });
}

// ───────────────────────────── Sonuçların açıklanması ─────────────────────────────

/**
 * Sonuçları açıklar: asil adaylara davet (+ hesap/aktivasyon), yedek ve reddedilenlere bilgi e-postası.
 * Tek transaction: herhangi bir adım başarısız olursa hiçbir sonuç açıklanmaz.
 */
export async function publishDecisions(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "application.decide");

  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: eventId }, select: { name: true, status: true, decisionsPublishedAt: true } });
      if (!event) throw errors.notFound("Etkinlik bulunamadı.");
      if (event.status !== "PUBLISHED") throw errors.conflict("Yalnızca yayındaki etkinliğin sonuçları açıklanabilir.");
      if (event.decisionsPublishedAt) throw errors.conflict("Sonuçlar zaten açıklandı.");

      const apps = await tx.application.findMany({
        where: { eventId, status: { in: ["ACCEPTED", "WAITLISTED", "REJECTED"] } },
        orderBy: [{ computedScore: { sort: "desc", nulls: "last" } }, { submittedAt: "asc" }],
        select: { id: true, status: true, category: true, email: true, fullName: true },
      });
      const pending = await tx.application.count({ where: { eventId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } });
      if (pending > 0) throw errors.conflict(`Karar verilmemiş ${pending} başvuru var. Önce seçimi uygulayın.`);

      const quotas = await tx.eventQuota.findMany({ where: { eventId } });
      for (const q of quotas) {
        const accepted = apps.filter((a) => a.category === q.category && a.status === "ACCEPTED").length;
        if (accepted > q.seats) throw errors.conflict(`${q.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı"} asil listesi kontenjanı (${q.seats}) aşıyor.`);
      }

      await tx.event.update({ where: { id: eventId }, data: { decisionsPublishedAt: new Date() } });

      let invited = 0;
      for (const app of apps) {
        if (app.status === "ACCEPTED") {
          await inviteApplicant(tx, eventId, app.id, { actorId: actor.userId, fromWaitlist: false });
          invited++;
        } else {
          await enqueueEmail(tx, {
            to: app.email,
            eventId,
            entityType: "Application",
            entityId: app.id,
            content:
              app.status === "WAITLISTED"
                ? emailTemplates.waitlisted({ eventName: event.name, fullName: app.fullName })
                : emailTemplates.rejected({ eventName: event.name, fullName: app.fullName }),
          });
        }
      }

      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "selection.published",
        entityType: "Event",
        entityId: eventId,
        metadata: { invited, notified: apps.length - invited },
      });
      return { invited, notified: apps.length - invited };
    },
    { timeout: 60_000 },
  );
}

/** Organizatörün yedek listeden elle davet göndermesi (boş kontenjan varsa). */
export async function inviteFromWaitlist(actor: Actor, eventId: string, applicationId: string) {
  assertEventPermission(actor, eventId, "invitation.manage");
  return db.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id: eventId }, select: { decisionsPublishedAt: true, status: true } });
    if (!event?.decisionsPublishedAt || event.status !== "PUBLISHED") throw errors.conflict("Önce sonuçlar açıklanmalı.");
    return inviteApplicant(tx, eventId, applicationId, { actorId: actor.userId, fromWaitlist: true });
  });
}

// ───────────────────────────── Katılımcı yanıtı ─────────────────────────────

const respondSchema = z.object({ invitationId: z.uuid(), accept: z.boolean() });

/** Davet yalnızca davet edilen kişi tarafından yanıtlanabilir (sahiplik kontrolü). */
export async function respondToInvitation(userId: string, input: unknown) {
  const { invitationId, accept } = parseInput(respondSchema, input);

  const outcome = await db.$transaction(async (tx) => {
    // Eş zamanlı iki yanıtı (çift tıklama) engellemek için satır kilidi.
    await tx.$queryRaw`SELECT id FROM "ParticipationInvitation" WHERE id = ${invitationId}::uuid FOR UPDATE`;
    const invitation = await tx.participationInvitation.findFirst({
      where: { id: invitationId, application: { userId } },
      include: { application: { select: { id: true, eventId: true, category: true } } },
    });
    if (!invitation) throw errors.notFound("Davet bulunamadı.");
    if (invitation.status !== "PENDING") throw errors.conflict("Bu davet zaten yanıtlanmış.");

    const { eventId, category } = invitation.application;
    if (invitation.expiresAt <= new Date()) {
      // Hata fırlatmak transaction'ı geri alırdı; önce durumu kaydedip sonra kullanıcıya bildiriyoruz.
      await tx.participationInvitation.update({ where: { id: invitation.id }, data: { status: "EXPIRED" } });
      await promoteFromWaitlist(tx, eventId, category, null);
      return "expired" as const;
    }

    await tx.participationInvitation.update({
      where: { id: invitation.id },
      data: { status: accept ? "CONFIRMED" : "DECLINED", respondedAt: new Date() },
    });

    if (accept) {
      await tx.eventMember.upsert({
        where: { eventId_userId_role: { eventId, userId, role: "PARTICIPANT" } },
        create: { eventId, userId, role: "PARTICIPANT", category },
        update: { isActive: true, category },
      });
    } else {
      await promoteFromWaitlist(tx, eventId, category, null);
    }

    await writeAudit(tx, {
      actorId: userId,
      eventId,
      action: accept ? "invitation.confirmed" : "invitation.declined",
      entityType: "ParticipationInvitation",
      entityId: invitation.id,
    });
    return "done" as const;
  });

  if (outcome === "expired") throw errors.conflict("Davetin onay süresi doldu.");
}

/** Onay süresi geçen davetleri düşürür ve yerlerine yedek adayları davet eder (arka plan işi). */
export async function expireInvitations(now = new Date()) {
  const expired = await db.participationInvitation.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    select: { id: true, application: { select: { eventId: true, category: true } } },
    take: 50,
  });
  for (const inv of expired) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.participationInvitation.updateMany({
        where: { id: inv.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
      if (count === 1) {
        await writeAudit(tx, {
          eventId: inv.application.eventId,
          action: "invitation.expired",
          entityType: "ParticipationInvitation",
          entityId: inv.id,
        });
        await promoteFromWaitlist(tx, inv.application.eventId, inv.application.category, null);
      }
    });
  }
  return expired.length;
}

// ───────────────────────────── Listeler ─────────────────────────────

export function listMyInvitations(userId: string) {
  return db.participationInvitation.findMany({
    where: { application: { userId } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      expiresAt: true,
      fromWaitlist: true,
      application: { select: { category: true, event: { select: { name: true, slug: true } } } },
    },
  });
}

export async function listInvitations(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "invitation.manage");
  const [invitations, waitlist, quotas] = await Promise.all([
    db.participationInvitation.findMany({
      where: { application: { eventId } },
      orderBy: { createdAt: "asc" },
      include: { application: { select: { id: true, fullName: true, email: true, category: true } } },
    }),
    db.application.findMany({
      where: { eventId, status: "WAITLISTED", invitation: null },
      orderBy: [{ computedScore: { sort: "desc", nulls: "last" } }, { submittedAt: "asc" }],
      select: { id: true, fullName: true, category: true, computedScore: true },
    }),
    db.eventQuota.findMany({ where: { eventId } }),
  ]);
  const taken = (category: ParticipantCategory) =>
    invitations.filter((i) => i.application.category === category && (ACTIVE_INVITATION as readonly string[]).includes(i.status)).length;
  return {
    invitations,
    waitlist: waitlist.map((w) => ({ ...w, computedScore: w.computedScore?.toString() ?? null })),
    quotas: quotas.map((q) => ({ category: q.category, seats: q.seats, taken: taken(q.category) })),
  };
}
