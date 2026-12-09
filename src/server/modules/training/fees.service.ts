import "server-only";
import { z } from "zod";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { Prisma } from "@/generated/prisma/client";
import type { TrainingStaffRole } from "@/generated/prisma/enums";
import { csvCell } from "../applications/evaluation.rules";
import { assertWritable, loadSession } from "./training.access";
import { payoutAmount, resolveRate } from "./training.rules";

/**
 * Eğitmen ve yardımcı eğitmen ücretleri (madde 07).
 *
 *  Bildirim → Onay → Hakediş:
 *   1. Görevli gerçekleşen süreyi bildirir (isteğe bağlı).
 *   2. Organizatör gerçekleşen süreyi ONAYLAR → hakediş "ödeme bekliyor" olarak, o anki tarifenin
 *      saatlik ücreti anlık görüntü alınarak hesaplanır.
 *   3. Organizatör hakedişi onaylar (tutar kesinleşir) → ödendi olarak işaretler (tarih + açıklama).
 *
 *  - Tarife değiştiğinde yalnızca "ödeme bekliyor" hakedişler yeniden hesaplanır; onaylı/ödenmiş olanlar korunur (kabul testi 16).
 *  - Onaydan sonra süre/tutar ancak gerekçeli DÜZELTME ile değişir; düzeltme silinmez ve denetim kaydına yazılır (kabul testi 17).
 *  - Görevli yalnızca kendi hakedişini görür; başkasının ücreti 404 döner (kabul testi 18).
 */

const money = (n: number) => new Prisma.Decimal(n.toFixed(2));

async function activeRates(client: Db, eventId: string) {
  const rates = await client.feeRate.findMany({ where: { eventId, isActive: true } });
  return rates.map((r) => ({ id: r.id, role: r.role, userId: r.userId, sessionId: r.sessionId, hourlyRate: Number(r.hourlyRate) }));
}

// ───────────────────────────── Tarifeler ─────────────────────────────

const rateSchema = z.object({
  role: z.enum(["INSTRUCTOR", "ASSISTANT"]),
  userId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  sessionId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  hourlyRate: z.coerce.number({ error: "Saatlik ücret sayı olmalı." }).min(0, "Ücret negatif olamaz.").max(100_000),
});

/**
 * Tarife belirleme: aynı kapsamdaki eski tarife pasifleştirilir, yeni satır eklenir (geçmiş korunur).
 * Etkilenen "ödeme bekliyor" hakedişler yeni tarifeyle yeniden hesaplanır.
 */
export async function setFeeRate(actor: Actor, eventId: string, input: unknown) {
  assertEventPermission(actor, eventId, "fee.manage");
  const data = parseInput(rateSchema, input);

  return db.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id: eventId }, select: { status: true } });
    if (!event) throw errors.notFound("Etkinlik bulunamadı.");
    assertWritable(event);
    if (data.sessionId && !(await tx.trainingSession.findFirst({ where: { id: data.sessionId, eventId } }))) {
      throw errors.notFound("Eğitim bulunamadı.");
    }
    if (data.userId) {
      const member = await tx.eventMember.findFirst({
        where: { eventId, userId: data.userId, isActive: true, role: data.role === "INSTRUCTOR" ? "INSTRUCTOR" : "ASSISTANT_INSTRUCTOR" },
      });
      if (!member) throw errors.validation("Kişi bu etkinlikte bu rolde görevli değil.");
    }

    // Aynı kapsamda eşzamanlı iki tarife isteği: kısmi benzersiz indeks ikinci aktif satırı reddeder.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`fee:${eventId}`}))`;
    const scope = { eventId, role: data.role, userId: data.userId ?? null, sessionId: data.sessionId ?? null };
    const previous = await tx.feeRate.findFirst({ where: { ...scope, isActive: true } });
    if (previous) await tx.feeRate.update({ where: { id: previous.id }, data: { isActive: false } });
    const rate = await tx.feeRate.create({ data: { ...scope, hourlyRate: money(data.hourlyRate), createdById: actor.userId } });

    const recalculated = await recalculatePending(tx, eventId);
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "fee.rateSet",
      entityType: "FeeRate",
      entityId: rate.id,
      metadata: { ...scope, hourlyRate: data.hourlyRate, previous: previous ? Number(previous.hourlyRate) : null, recalculated },
    });
    return rate;
  });
}

/** Yalnızca PENDING hakedişleri güncel tarifeyle yeniden hesaplar. */
async function recalculatePending(tx: Db, eventId: string) {
  const rates = await activeRates(tx, eventId);
  const pending = await tx.payout.findMany({
    where: { eventId, status: "PENDING" },
    include: { staff: { select: { userId: true, sessionId: true, role: true } } },
  });
  let changed = 0;
  for (const p of pending) {
    const rate = resolveRate(rates, p.staff);
    const hourly = rate?.hourlyRate ?? 0;
    if (hourly === Number(p.hourlyRate)) continue;
    await tx.payout.update({ where: { id: p.id }, data: { hourlyRate: money(hourly), amount: money(payoutAmount(p.minutes, hourly)) } });
    changed++;
  }
  return changed;
}

export async function listFeeRates(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "fee.manage");
  return db.feeRate.findMany({
    where: { eventId },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      user: { select: { fullName: true } },
      session: { select: { title: true } },
      createdBy: { select: { fullName: true } },
    },
  });
}

// ───────────────────────────── Süre bildirimi ve onayı ─────────────────────────────

const minutesField = z.coerce.number({ error: "Süre dakika cinsinden sayı olmalı." }).int().min(0).max(1440);

/** Görevli kendi gerçekleşen süresini bildirir (yalnızca kendisi için). */
export async function reportActualMinutes(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  const { minutes } = parseInput(z.object({ minutes: minutesField }), input);
  const session = await loadSession(db, eventId, sessionId);
  assertWritable(session.event);
  const staff = session.staff.find((s) => s.userId === actor.userId);
  if (!staff) throw errors.forbidden("Bu eğitimde görevli değilsiniz.");
  const payout = await db.payout.findUnique({ where: { staffId: staff.id } });
  if (payout) throw errors.conflict("Süre organizatör tarafından onaylandı; değişiklik için organizatöre başvurun.");
  await db.trainingStaff.update({ where: { id: staff.id }, data: { reportedMinutes: minutes, reportedAt: new Date() } });
}

/**
 * Organizatör gerçekleşen süreyi onaylar ve hakediş oluşturur. Bir görevli için tek hakediş olabilir
 * (staffId benzersiz); sonraki değişiklikler düzeltme ile yapılır.
 */
export async function approveMinutes(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  assertEventPermission(actor, eventId, "fee.manage");
  const { staffUserId, minutes } = parseInput(z.object({ staffUserId: z.uuid(), minutes: minutesField }), input);

  return db.$transaction(async (tx) => {
    const session = await loadSession(tx, eventId, sessionId);
    assertWritable(session.event);
    if (session.status === "CANCELLED") throw errors.conflict("İptal edilmiş eğitim için hakediş oluşturulamaz.");
    if (session.startsAt > new Date()) throw errors.conflict("Henüz gerçekleşmemiş eğitimin süresi onaylanamaz.");
    const staff = session.staff.find((s) => s.userId === staffUserId);
    if (!staff) throw errors.notFound("Görevli bulunamadı.");

    const rate = resolveRate(await activeRates(tx, eventId), { userId: staff.userId, sessionId, role: staff.role });
    if (!rate) throw errors.conflict(`Bu görevli için ${staff.role === "INSTRUCTOR" ? "eğitmen" : "yardımcı eğitmen"} ücret tarifesi tanımlı değil.`);

    try {
      const payout = await tx.payout.create({
        data: {
          eventId,
          staffId: staff.id,
          userId: staff.userId,
          minutes,
          hourlyRate: money(rate.hourlyRate),
          amount: money(payoutAmount(minutes, rate.hourlyRate)),
        },
      });
      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "fee.minutesApproved",
        entityType: "Payout",
        entityId: payout.id,
        metadata: { sessionId, staffUserId, minutes, hourlyRate: rate.hourlyRate },
      });
      return payout;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw errors.conflict("Bu görevlinin süresi zaten onaylanmış. Değişiklik için düzeltme yapın.");
      }
      throw error;
    }
  });
}

// ───────────────────────────── Hakediş durumu ve düzeltme ─────────────────────────────

async function lockPayout(tx: Db, eventId: string, payoutId: string) {
  const parsed = z.uuid().safeParse(payoutId);
  if (!parsed.success) throw errors.notFound("Hakediş bulunamadı.");
  await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${parsed.data}::uuid FOR UPDATE`;
  const payout = await tx.payout.findFirst({ where: { id: parsed.data, eventId } });
  if (!payout) throw errors.notFound("Hakediş bulunamadı.");
  return payout;
}

export async function approvePayout(actor: Actor, eventId: string, payoutId: string) {
  assertEventPermission(actor, eventId, "fee.manage");
  await db.$transaction(async (tx) => {
    const payout = await lockPayout(tx, eventId, payoutId);
    if (payout.status !== "PENDING") throw errors.conflict("Yalnızca ödeme bekleyen hakediş onaylanabilir.");
    await tx.payout.update({ where: { id: payout.id }, data: { status: "APPROVED", approvedById: actor.userId, approvedAt: new Date() } });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "fee.payoutApproved",
      entityType: "Payout",
      entityId: payout.id,
      metadata: { amount: payout.amount.toString() },
    });
  });
}

const paySchema = z.object({
  paidAt: z.coerce.date({ error: "Ödeme tarihini girin." }).refine((d) => d <= new Date(Date.now() + 24 * 3600 * 1000), "Ödeme tarihi gelecekte olamaz."),
  note: z.string().trim().min(3, "Ödeme açıklaması girin.").max(500),
});

export async function markPayoutPaid(actor: Actor, eventId: string, payoutId: string, input: unknown) {
  assertEventPermission(actor, eventId, "fee.manage");
  const { paidAt, note } = parseInput(paySchema, input);
  await db.$transaction(async (tx) => {
    const payout = await lockPayout(tx, eventId, payoutId);
    if (payout.status !== "APPROVED") throw errors.conflict("Önce hakedişi onaylayın.");
    await tx.payout.update({ where: { id: payout.id }, data: { status: "PAID", paidAt, paymentNote: note } });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "fee.payoutPaid",
      entityType: "Payout",
      entityId: payout.id,
      metadata: { amount: payout.amount.toString(), paidAt, note },
    });
  });
}

/**
 * Süre düzeltmesi. Hakedişin KENDİ saatlik ücreti (anlık görüntü) kullanılır: sonradan değişen tarife
 * onaylı hakedişe yansımaz. Ödenmiş hakediş düzeltilemez. Her düzeltme kalıcı olarak kaydedilir.
 */
export async function correctPayout(actor: Actor, eventId: string, payoutId: string, input: unknown) {
  assertEventPermission(actor, eventId, "fee.manage");
  const { minutes, reason } = parseInput(
    z.object({ minutes: minutesField, reason: z.string().trim().min(10, "Düzeltme gerekçesi en az 10 karakter olmalı.").max(1000) }),
    input,
  );
  return db.$transaction(async (tx) => {
    const payout = await lockPayout(tx, eventId, payoutId);
    if (payout.status === "PAID") throw errors.conflict("Ödenmiş hakediş düzeltilemez.");
    if (payout.minutes === minutes) throw errors.validation("Süre aynı; düzeltme gerekmiyor.");
    const newAmount = payoutAmount(minutes, Number(payout.hourlyRate));
    await tx.payout.update({ where: { id: payout.id }, data: { minutes, amount: money(newAmount) } });
    const adjustment = await tx.payoutAdjustment.create({
      data: {
        payoutId: payout.id,
        actorId: actor.userId,
        fromMinutes: payout.minutes,
        toMinutes: minutes,
        fromAmount: payout.amount,
        toAmount: money(newAmount),
        reason,
      },
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      eventId,
      action: "fee.payoutCorrected",
      entityType: "Payout",
      entityId: payout.id,
      metadata: { fromMinutes: payout.minutes, toMinutes: minutes, fromAmount: payout.amount.toString(), toAmount: newAmount, reason },
    });
    return adjustment;
  });
}

// ───────────────────────────── Görünümler ve raporlar ─────────────────────────────

const payoutInclude = {
  staff: { select: { role: true, reportedMinutes: true, session: { select: { id: true, title: true, startsAt: true, plannedMinutes: true } } } },
  user: { select: { fullName: true } },
  adjustments: { orderBy: { createdAt: "desc" as const }, include: { actor: { select: { fullName: true } } } },
} satisfies Prisma.PayoutInclude;

/** Görevlinin KENDİ hakedişleri. Sorgu kullanıcı kimliğiyle sınırlıdır; başkasının kaydı hiç okunmaz. */
export async function listMyPayouts(actor: Actor, eventId: string) {
  if (!hasEventPermission(actor, eventId, "fee.viewOwn") && !hasEventPermission(actor, eventId, "fee.manage")) throw errors.forbidden();
  const [payouts, assignments] = await Promise.all([
    db.payout.findMany({ where: { eventId, userId: actor.userId }, include: payoutInclude, orderBy: { createdAt: "asc" } }),
    db.trainingStaff.findMany({
      where: { userId: actor.userId, session: { eventId } },
      select: { id: true, role: true, reportedMinutes: true, payout: { select: { id: true } }, session: { select: { id: true, title: true, startsAt: true, plannedMinutes: true, status: true } } },
      orderBy: { session: { startsAt: "asc" } },
    }),
  ]);
  return { payouts: payouts.map(serializePayout), assignments, totals: totals(payouts) };
}

/** Tek hakediş: organizatör veya hakedişin sahibi. Diğer herkes için "bulunamadı". */
export async function getPayout(actor: Actor, eventId: string, payoutId: string) {
  const parsed = z.uuid().safeParse(payoutId);
  if (!parsed.success) throw errors.notFound("Hakediş bulunamadı.");
  const isManager = hasEventPermission(actor, eventId, "fee.manage");
  const payout = await db.payout.findFirst({
    where: { id: parsed.data, eventId, ...(isManager ? {} : { userId: actor.userId }) },
    include: payoutInclude,
  });
  if (!payout) throw errors.notFound("Hakediş bulunamadı.");
  return serializePayout(payout);
}

type PayoutRow = Prisma.PayoutGetPayload<{ include: typeof payoutInclude }>;

function serializePayout(p: PayoutRow) {
  return {
    ...p,
    hourlyRate: Number(p.hourlyRate),
    amount: Number(p.amount),
    adjustments: p.adjustments.map((a) => ({ ...a, fromAmount: Number(a.fromAmount), toAmount: Number(a.toAmount) })),
  };
}

function totals(payouts: ReadonlyArray<{ minutes: number; amount: Prisma.Decimal | number; status: string }>) {
  const sum = (filter: (p: { status: string }) => boolean) =>
    Math.round(payouts.filter(filter).reduce((acc, p) => acc + Number(p.amount), 0) * 100) / 100;
  return {
    minutes: payouts.reduce((acc, p) => acc + p.minutes, 0),
    amount: sum(() => true),
    pending: sum((p) => p.status === "PENDING"),
    approved: sum((p) => p.status === "APPROVED"),
    paid: sum((p) => p.status === "PAID"),
  };
}

/** Organizatör: tüm görevler, onay bekleyen süreler, kişi bazında toplamlar ve etkinlik maliyeti. */
export async function getFeeOverview(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "fee.manage");
  const [staff, payouts, rates] = await Promise.all([
    db.trainingStaff.findMany({
      where: { session: { eventId } },
      select: {
        id: true,
        role: true,
        userId: true,
        reportedMinutes: true,
        user: { select: { fullName: true } },
        session: { select: { id: true, title: true, startsAt: true, plannedMinutes: true, status: true } },
        payout: { select: { id: true } },
      },
      orderBy: { session: { startsAt: "asc" } },
    }),
    db.payout.findMany({ where: { eventId }, include: payoutInclude, orderBy: { createdAt: "asc" } }),
    activeRates(db, eventId),
  ]);

  const byPerson = new Map<string, { userId: string; fullName: string; payouts: PayoutRow[] }>();
  for (const p of payouts) {
    const entry = byPerson.get(p.userId) ?? { userId: p.userId, fullName: p.user.fullName, payouts: [] };
    entry.payouts.push(p);
    byPerson.set(p.userId, entry);
  }

  return {
    toApprove: staff
      .filter((s) => !s.payout && s.session.status !== "CANCELLED")
      .map((s) => ({
        ...s,
        suggestedMinutes: s.reportedMinutes ?? s.session.plannedMinutes,
        rate: resolveRate(rates, { userId: s.userId, sessionId: s.session.id, role: s.role as TrainingStaffRole })?.hourlyRate ?? null,
        started: s.session.startsAt <= new Date(),
      })),
    payouts: payouts.map(serializePayout),
    people: [...byPerson.values()].map((p) => ({ userId: p.userId, fullName: p.fullName, ...totals(p.payouts) })),
    total: totals(payouts),
  };
}

/** Ödeme ve maliyet raporu (CSV). Ücret verisi içerdiği için yalnızca organizatör; dışa aktarım denetlenir. */
export async function exportPayoutsCsv(actor: Actor, eventId: string): Promise<string> {
  assertEventPermission(actor, eventId, "fee.manage");
  const payouts = await db.payout.findMany({ where: { eventId }, include: payoutInclude, orderBy: [{ user: { fullName: "asc" } }, { createdAt: "asc" }] });
  const STATUS = { PENDING: "Ödeme bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi" } as const;
  const header = ["Görevli", "Rol", "Eğitim", "Eğitim tarihi", "Planlanan (dk)", "Onaylanan (dk)", "Saatlik ücret", "Tutar", "Durum", "Ödeme tarihi", "Ödeme açıklaması", "Düzeltme sayısı"];
  const lines = payouts.map((p) =>
    [
      p.user.fullName,
      p.staff.role === "INSTRUCTOR" ? "Eğitmen" : "Yardımcı eğitmen",
      p.staff.session.title,
      p.staff.session.startsAt.toISOString(),
      p.staff.session.plannedMinutes,
      p.minutes,
      p.hourlyRate.toString(),
      p.amount.toString(),
      STATUS[p.status],
      p.paidAt?.toISOString() ?? "",
      p.paymentNote ?? "",
      p.adjustments.length,
    ]
      .map(csvCell)
      .join(";"),
  );
  const t = totals(payouts);
  lines.push(["TOPLAM", "", "", "", "", t.minutes, "", t.amount.toFixed(2), "", "", "", ""].map(csvCell).join(";"));
  await writeAudit(db, { actorId: actor.userId, eventId, action: "fee.exported", entityType: "Event", entityId: eventId, metadata: { rows: payouts.length } });
  return "﻿" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
}

