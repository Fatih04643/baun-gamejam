import "server-only";
import { db } from "@/server/db";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { getEnv } from "@/server/env";
import { formatDateTime } from "@/lib/format";
import { parseEventSettings } from "../events/event-settings";
import { notifyUsers } from "./notifications.service";

/**
 * Otomatik hatırlatmalar (madde 14): başvuru son günü, katılım onayı, yaklaşan eğitim, oyun teslimi, jüri değerlendirmesi.
 * Süreler etkinlik ayarlarından okunur (0 = kapalı). Her hatırlatmanın sabit bir dedupeKey'i vardır; işçi kaç kez
 * çalışırsa çalışsın aynı kişiye aynı hatırlatma bir kez gider (Notification @@unique([userId, dedupeKey])).
 * Hesabı olmayan başvuru adayları için tekrar kontrolü e-posta kuyruğu üzerinden yapılır.
 */

const HOUR = 3_600_000;

export async function runReminders(now = new Date()) {
  const events = await db.event.findMany({
    where: { status: "PUBLISHED" },
    select: { id: true, name: true, slug: true, settings: true },
  });
  const counts = { application: 0, invitation: 0, training: 0, submission: 0, jury: 0 };
  for (const event of events) {
    const r = parseEventSettings(event.settings).reminders;
    if (r.applicationHours) counts.application += await remindApplicants(event, r.applicationHours, now);
    if (r.invitationHours) counts.invitation += await remindInvitations(event, r.invitationHours, now);
    if (r.trainingHours) counts.training += await remindTrainings(event, r.trainingHours, now);
    if (r.submissionHours) counts.submission += await remindSubmissions(event, r.submissionHours, now);
    if (r.juryEveryHours) counts.jury += await remindJury(event, r.juryEveryHours, now);
  }
  return counts;
}

type Ev = { id: string; name: string; slug: string };
const url = (path: string) => `${getEnv().APP_URL}${path}`;

/** E-postasını doğrulamış ama başvurusunu göndermemiş adaylara, başvuru kapanmadan önce. */
async function remindApplicants(event: Ev, hours: number, now: Date) {
  const phase = await db.eventPhase.findUnique({ where: { eventId_type: { eventId: event.id, type: "APPLICATION" } }, select: { endsAt: true } });
  if (!phase || phase.endsAt <= now || phase.endsAt.getTime() - now.getTime() > hours * HOUR) return 0;

  const verified = await db.authToken.findMany({
    where: { eventId: event.id, purpose: "EMAIL_VERIFICATION", usedAt: { not: null } },
    select: { email: true },
    distinct: ["email"],
  });
  if (verified.length === 0) return 0;
  const applied = new Set(
    (await db.application.findMany({ where: { eventId: event.id, email: { in: verified.map((v) => v.email) } }, select: { email: true } })).map((a) => a.email),
  );
  let sent = 0;
  for (const { email } of verified) {
    if (applied.has(email)) continue;
    const entityId = `${event.id}:${email}`;
    // Hesapsız aday: tekrar kontrolü e-posta kuyruğunda.
    const already = await db.emailOutbox.count({ where: { templateKey: "reminder.application", entityType: "Reminder", entityId } });
    if (already) continue;
    await enqueueEmail(db, {
      to: email,
      content: emailTemplates.reminder({
        eventName: event.name,
        fullName: "aday",
        topic: "application",
        message: `Başvurular ${formatDateTime(phase.endsAt)} tarihinde kapanıyor. E-posta adresinizi doğruladınız ancak başvurunuzu henüz göndermediniz.`,
        link: url(`/etkinlik/${event.slug}`),
      }),
      eventId: event.id,
      entityType: "Reminder",
      entityId,
    });
    sent++;
  }
  return sent;
}

/** Yanıt bekleyen katılım davetleri, süre dolmadan önce. */
async function remindInvitations(event: Ev, hours: number, now: Date) {
  const invitations = await db.participationInvitation.findMany({
    where: {
      status: "PENDING",
      expiresAt: { gt: now, lte: new Date(now.getTime() + hours * HOUR) },
      application: { eventId: event.id, userId: { not: null } },
    },
    select: { id: true, expiresAt: true, application: { select: { userId: true } } },
  });
  let sent = 0;
  for (const inv of invitations) {
    sent += await notifyUsers(db, [inv.application.userId!], {
      eventId: event.id,
      kind: "reminder.invitation",
      title: "Katılımınızı onaylamayı unutmayın",
      body: `Davetiniz ${formatDateTime(inv.expiresAt)} tarihinde sona eriyor.`,
      link: "/panel",
      dedupeKey: `reminder:invitation:${inv.id}`,
      email: (u) =>
        emailTemplates.reminder({
          eventName: event.name,
          fullName: u.fullName,
          topic: "invitation",
          message: `Katılım davetiniz ${formatDateTime(inv.expiresAt)} tarihinde sona eriyor. Onaylanmayan davetler yedek adaylara aktarılır.`,
          link: url("/panel"),
        }),
    });
  }
  return sent;
}

/** Yaklaşan eğitim: katılımcılara ve görevlilere. */
async function remindTrainings(event: Ev, hours: number, now: Date) {
  const sessions = await db.trainingSession.findMany({
    where: { eventId: event.id, status: "SCHEDULED", startsAt: { gt: now, lte: new Date(now.getTime() + hours * HOUR) } },
    select: { id: true, title: true, startsAt: true, location: true, staff: { select: { userId: true } } },
  });
  if (sessions.length === 0) return 0;
  const participants = (
    await db.eventMember.findMany({ where: { eventId: event.id, role: "PARTICIPANT", isActive: true }, select: { userId: true } })
  ).map((m) => m.userId);
  let sent = 0;
  for (const s of sessions) {
    const when = formatDateTime(s.startsAt);
    sent += await notifyUsers(db, [...participants, ...s.staff.map((st) => st.userId)], {
      eventId: event.id,
      kind: "reminder.training",
      title: `Yaklaşan eğitim: ${s.title}`,
      body: `${when} · ${s.location}`,
      link: `/panel/egitim/${event.id}/${s.id}`,
      dedupeKey: `reminder:training:${s.id}`,
      email: (u) =>
        emailTemplates.reminder({
          eventName: event.name,
          fullName: u.fullName,
          topic: "training",
          message: `"${s.title}" eğitimi ${when} tarihinde ${s.location} konumunda başlıyor.`,
          link: url(`/panel/egitim/${event.id}/${s.id}`),
        }),
    });
  }
  return sent;
}

/** Oyun teslimi: kesinleştirilmiş sürümü olmayan takımların üyelerine, son tarihten önce. */
async function remindSubmissions(event: Ev, hours: number, now: Date) {
  const jam = await db.gameJam.findUnique({ where: { eventId: event.id }, select: { startsAt: true, endsAt: true } });
  if (!jam || now < jam.startsAt || jam.endsAt <= now || jam.endsAt.getTime() - now.getTime() > hours * HOUR) return 0;
  const teams = await db.team.findMany({
    where: { eventId: event.id, isActive: true, OR: [{ game: null }, { game: { finalVersionId: null } }] },
    select: { id: true, members: { where: { isActive: true }, select: { userId: true } } },
  });
  const when = formatDateTime(jam.endsAt);
  let sent = 0;
  for (const team of teams) {
    sent += await notifyUsers(db, team.members.map((m) => m.userId), {
      eventId: event.id,
      kind: "reminder.submission",
      title: "Oyun teslimi yaklaşıyor",
      body: `Son teslim: ${when}. Jüriye sunulacak sürümü kesinleştirmeyi unutmayın.`,
      link: `/panel/jam/${event.id}/oyun`,
      // Son tarih uzatılırsa yeni son tarih için tekrar hatırlatılır.
      dedupeKey: `reminder:submission:${team.id}:${jam.endsAt.toISOString()}`,
      email: (u) =>
        emailTemplates.reminder({
          eventName: event.name,
          fullName: u.fullName,
          topic: "submission",
          message: `Game Jam teslimi ${when} tarihinde kapanıyor. Takımınız henüz bir sürümü kesinleştirmedi.`,
          link: url(`/panel/jam/${event.id}/oyun`),
        }),
    });
  }
  return sent;
}

/** Teslim bittikten sonra, sonuçlar açıklanana kadar: eksik değerlendirmesi olan jüri üyelerine (aralıklı). */
async function remindJury(event: Ev, everyHours: number, now: Date) {
  const jam = await db.gameJam.findUnique({ where: { eventId: event.id }, select: { endsAt: true, resultsPublishedAt: true } });
  if (!jam || now < jam.endsAt || jam.resultsPublishedAt) return 0;
  const [jurors, games] = await Promise.all([
    db.eventMember.findMany({ where: { eventId: event.id, role: "JURY", isActive: true }, select: { userId: true } }),
    db.game.findMany({ where: { eventId: event.id, versions: { some: {} } }, select: { id: true } }),
  ]);
  if (games.length === 0) return 0;
  const submitted = await db.juryEvaluation.groupBy({
    by: ["juryId"],
    where: { eventId: event.id, status: "SUBMITTED" },
    _count: { _all: true },
  });
  const done = new Map(submitted.map((s) => [s.juryId, s._count._all]));
  const slot = Math.floor((now.getTime() - jam.endsAt.getTime()) / (everyHours * HOUR));
  let sent = 0;
  for (const { userId } of jurors) {
    const missing = games.length - (done.get(userId) ?? 0);
    if (missing <= 0) continue;
    sent += await notifyUsers(db, [userId], {
      eventId: event.id,
      kind: "reminder.jury",
      title: "Bekleyen jüri değerlendirmeleriniz var",
      body: `${missing} oyunun değerlendirmesi henüz gönderilmedi.`,
      link: `/panel/jam/${event.id}/juri`,
      dedupeKey: `reminder:jury:${event.id}:${slot}`,
      email: (u) =>
        emailTemplates.reminder({
          eventName: event.name,
          fullName: u.fullName,
          topic: "jury",
          message: `${missing} oyunun değerlendirmesini henüz göndermediniz. Sonuçlar tüm değerlendirmeler tamamlanınca açıklanabilir.`,
          link: url(`/panel/jam/${event.id}/juri`),
        }),
    });
  }
  return sent;
}
