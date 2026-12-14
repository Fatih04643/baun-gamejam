import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import type { Actor } from "@/server/auth/permissions";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";

/**
 * Sponsor, kaynak ve bütçe (madde 17).
 *  - Nakdi sponsorluk bütçeye gelir olarak, eğitmen hakedişleri ve ikram planları gider olarak OTOMATİK yansır
 *    (elle girilmez → çift sayım olmaz). Elle girilen gelir/gider kayıtları bunlara eklenir.
 *  - Ekipman tahsisi stok satırı kilitlenerek yapılır: eşzamanlı iki tahsis stoku aşamaz.
 *  - Çalışma alanı kapasitesi, tahsis edilen takımların aktif üye sayısıyla denetlenir.
 *  - Tüm değişiklikler denetim kaydına yazılır; arşivlenmiş etkinlikte değişiklik yapılamaz.
 */

const uuid = (v: unknown, message = "Kayıt bulunamadı.") => {
  const p = z.uuid().safeParse(v);
  if (!p.success) throw errors.notFound(message);
  return p.data;
};
const optionalUuid = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid().nullable());
const money = z.coerce.number().min(0, "Tutar negatif olamaz.").max(100_000_000).transform((v) => Math.round(v * 100) / 100);

async function loadWritable(actor: Actor, eventId: string) {
  const id = uuid(eventId, "Etkinlik bulunamadı.");
  assertEventPermission(actor, id, "organization.manage");
  const event = await db.event.findUnique({ where: { id }, select: { id: true, status: true, name: true, year: true } });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
  return event;
}

function audit(tx: Db, actor: Actor, eventId: string, action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  return writeAudit(tx, { actorId: actor.userId, eventId, action, entityType, entityId, metadata });
}

// ───────────── Sponsorlar ─────────────

const sponsorSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(60),
    url: z.preprocess(
      (v) => (v === "" ? null : v),
      z.url({ protocol: /^https?$/, message: "Geçerli bir http(s) bağlantısı girin." }).max(300).nullable().default(null),
    ),
    supportType: z.enum(["CASH", "IN_KIND"]),
    cashAmount: money.default(0),
    inKindDescription: z.string().trim().max(500).default(""),
    inKindValue: money.default(0),
    isPublic: z.boolean().default(true),
    order: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .refine((v) => (v.supportType === "CASH" ? v.cashAmount > 0 : v.inKindDescription.length >= 3), {
    message: "Nakdi destekte tutar, ayni destekte açıklama gerekli.",
    path: ["cashAmount"],
  });

export async function saveSponsor(actor: Actor, eventId: string, sponsorId: string | null, input: unknown, logo: File | null) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(sponsorSchema, input);
  if (data.supportType === "CASH") Object.assign(data, { inKindDescription: "", inKindValue: 0 });
  else data.cashAmount = 0;
  const validLogo = logo && logo.size > 0 ? await validateUpload(logo, { maxBytes: 2 * 1024 * 1024, allowed: ["png", "jpeg", "webp"], field: "logo" }) : null;

  let discard: (() => Promise<void>) | null = null;
  let oldKey: string | null = null;
  try {
    const result = await db.$transaction(async (tx) => {
      let logoFileId: string | undefined;
      if (validLogo) {
        const stored = await storeFile(tx, validLogo, { ownerId: actor.userId, purpose: "SPONSOR_LOGO", visibility: data.isPublic ? "PUBLIC" : "PRIVATE" });
        discard = stored.discard;
        logoFileId = stored.record.id;
      }
      const values = { ...data, cashAmount: new Prisma.Decimal(data.cashAmount), inKindValue: new Prisma.Decimal(data.inKindValue), ...(logoFileId ? { logoFileId } : {}) };
      let id: string;
      if (sponsorId) {
        const existing = await tx.sponsor.findFirst({ where: { id: uuid(sponsorId), eventId: event.id }, select: { id: true, logo: { select: { id: true, storageKey: true } } } });
        if (!existing) throw errors.notFound("Sponsor bulunamadı.");
        await tx.sponsor.update({ where: { id: existing.id }, data: values });
        if (logoFileId && existing.logo) {
          await tx.storedFile.update({ where: { id: existing.logo.id }, data: { deletedAt: new Date() } });
          oldKey = existing.logo.storageKey;
        }
        id = existing.id;
      } else {
        id = (await tx.sponsor.create({ data: { ...values, eventId: event.id }, select: { id: true } })).id;
      }
      await audit(tx, actor, event.id, sponsorId ? "sponsor.update" : "sponsor.create", "Sponsor", id, { name: data.name, supportType: data.supportType, cashAmount: data.cashAmount });
      return { id };
    });
    if (oldKey) await deleteObject(oldKey).catch(() => {});
    return result;
  } catch (error) {
    if (discard) await (discard as () => Promise<void>)().catch(() => {});
    throw error;
  }
}

export async function deleteSponsor(actor: Actor, eventId: string, sponsorId: string) {
  const event = await loadWritable(actor, eventId);
  const sponsor = await db.sponsor.findFirst({ where: { id: uuid(sponsorId), eventId: event.id }, select: { id: true, name: true, logo: { select: { id: true, storageKey: true } } } });
  if (!sponsor) throw errors.notFound("Sponsor bulunamadı.");
  await db.$transaction(async (tx) => {
    await tx.sponsor.delete({ where: { id: sponsor.id } });
    if (sponsor.logo) await tx.storedFile.update({ where: { id: sponsor.logo.id }, data: { deletedAt: new Date() } });
    await audit(tx, actor, event.id, "sponsor.delete", "Sponsor", sponsor.id, { name: sponsor.name });
  });
  if (sponsor.logo) await deleteObject(sponsor.logo.storageKey).catch(() => {});
}

export function listSponsors(eventId: string, publicOnly: boolean) {
  return db.sponsor.findMany({
    where: { eventId, ...(publicOnly ? { isPublic: true } : {}) },
    orderBy: [{ order: "asc" }, { name: "asc" }],
    select: { id: true, name: true, category: true, url: true, logoFileId: true, supportType: true, cashAmount: true, inKindDescription: true, inKindValue: true, isPublic: true, order: true },
  });
}

// ───────────── Bütçe ─────────────

const entrySchema = z.object({
  kind: z.enum(["INCOME", "EXPENSE"]),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().min(2).max(300),
  amount: money.refine((v) => v > 0, "Tutar sıfırdan büyük olmalı."),
  occurredOn: z.iso.date("Tarih geçersiz."),
  sponsorId: optionalUuid.default(null),
});

export async function saveBudgetEntry(actor: Actor, eventId: string, entryId: string | null, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(entrySchema, input);
  return db.$transaction(async (tx) => {
    if (data.sponsorId && !(await tx.sponsor.count({ where: { id: data.sponsorId, eventId: event.id } }))) {
      throw errors.validation("Sponsor bulunamadı.", { sponsorId: ["Sponsor bulunamadı."] });
    }
    const values = { ...data, amount: new Prisma.Decimal(data.amount), occurredOn: new Date(`${data.occurredOn}T00:00:00Z`) };
    let id: string;
    if (entryId) {
      const updated = await tx.budgetEntry.updateMany({ where: { id: uuid(entryId), eventId: event.id }, data: values });
      if (!updated.count) throw errors.notFound("Kayıt bulunamadı.");
      id = entryId;
    } else {
      id = (await tx.budgetEntry.create({ data: { ...values, eventId: event.id, createdById: actor.userId }, select: { id: true } })).id;
    }
    await audit(tx, actor, event.id, entryId ? "budget.update" : "budget.create", "BudgetEntry", id, { kind: data.kind, category: data.category, amount: data.amount });
    return { id };
  });
}

export async function deleteBudgetEntry(actor: Actor, eventId: string, entryId: string) {
  const event = await loadWritable(actor, eventId);
  await db.$transaction(async (tx) => {
    const entry = await tx.budgetEntry.findFirst({ where: { id: uuid(entryId), eventId: event.id }, select: { id: true, amount: true, category: true } });
    if (!entry) throw errors.notFound("Kayıt bulunamadı.");
    await tx.budgetEntry.delete({ where: { id: entry.id } });
    await audit(tx, actor, event.id, "budget.delete", "BudgetEntry", entry.id, { category: entry.category, amount: Number(entry.amount) });
  });
}

const n = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v));

/**
 * Etkinlik maliyet raporu. Otomatik kalemler:
 *  - Gelir: nakdi sponsorluk.
 *  - Gider: eğitmen hakedişleri (ödenen + onaylanan = kesinleşmiş, bekleyen = öngörülen), ikram planları (tahmini).
 * Ayni destek bütçe toplamına girmez, ayrıca "ayni katkı değeri" olarak gösterilir.
 */
export async function getBudgetReport(actor: Actor, eventId: string) {
  const id = uuid(eventId, "Etkinlik bulunamadı.");
  assertEventPermission(actor, id, "organization.manage");
  const [entries, sponsors, payouts, catering] = await Promise.all([
    db.budgetEntry.findMany({ where: { eventId: id }, orderBy: { occurredOn: "desc" }, select: { id: true, kind: true, category: true, description: true, amount: true, occurredOn: true, sponsor: { select: { name: true } } } }),
    db.sponsor.findMany({ where: { eventId: id }, select: { name: true, supportType: true, cashAmount: true, inKindValue: true } }),
    db.payout.groupBy({ by: ["status"], where: { eventId: id }, _sum: { amount: true } }),
    db.cateringPlan.aggregate({ where: { eventId: id }, _sum: { estimatedCost: true } }),
  ]);
  const payoutBy = Object.fromEntries(payouts.map((p) => [p.status, n(p._sum.amount)])) as Record<string, number>;
  const lines: Array<{ kind: "INCOME" | "EXPENSE"; category: string; amount: number; source: "auto" | "manual"; note?: string }> = [];

  const sponsorCash = sponsors.reduce((s, x) => s + n(x.cashAmount), 0);
  if (sponsorCash) lines.push({ kind: "INCOME", category: "Sponsorluk (nakdi)", amount: sponsorCash, source: "auto" });
  const instructorCommitted = (payoutBy.PAID ?? 0) + (payoutBy.APPROVED ?? 0);
  const instructorPending = payoutBy.PENDING ?? 0;
  if (instructorCommitted) lines.push({ kind: "EXPENSE", category: "Eğitmen ücretleri", amount: instructorCommitted, source: "auto", note: "onaylı + ödenmiş" });
  if (instructorPending) lines.push({ kind: "EXPENSE", category: "Eğitmen ücretleri (bekleyen)", amount: instructorPending, source: "auto", note: "onay bekliyor" });
  const cateringCost = n(catering._sum.estimatedCost);
  if (cateringCost) lines.push({ kind: "EXPENSE", category: "Yemek/ikram (plan)", amount: cateringCost, source: "auto", note: "tahmini" });

  const manual = new Map<string, number>();
  for (const e of entries) manual.set(`${e.kind}|${e.category}`, (manual.get(`${e.kind}|${e.category}`) ?? 0) + n(e.amount));
  for (const [key, amount] of manual) {
    const [kind, category] = key.split("|") as ["INCOME" | "EXPENSE", string];
    lines.push({ kind, category, amount, source: "manual" });
  }

  const income = lines.filter((l) => l.kind === "INCOME").reduce((s, l) => s + l.amount, 0);
  const expense = lines.filter((l) => l.kind === "EXPENSE").reduce((s, l) => s + l.amount, 0);
  return {
    lines,
    entries: entries.map((e) => ({ ...e, amount: n(e.amount) })),
    totals: {
      income: round(income),
      expense: round(expense),
      balance: round(income - expense),
      inKindValue: round(sponsors.reduce((s, x) => s + n(x.inKindValue), 0)),
      instructorCommitted: round(instructorCommitted),
      instructorPending: round(instructorPending),
    },
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

// ───────────── Ekipman envanteri ve tahsis ─────────────

const equipmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.string().trim().min(2).max(60),
  quantity: z.coerce.number().int().min(0).max(10_000),
  notes: z.string().trim().max(500).default(""),
});

export async function saveEquipment(actor: Actor, eventId: string, equipmentId: string | null, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(equipmentSchema, input);
  return db.$transaction(async (tx) => {
    let id: string;
    if (equipmentId) {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Equipment" WHERE "id" = ${uuid(equipmentId)}::uuid AND "eventId" = ${event.id}::uuid FOR UPDATE`;
      if (!rows[0]) throw errors.notFound("Ekipman bulunamadı.");
      const allocated = await tx.equipmentAllocation.aggregate({ where: { equipmentId: rows[0].id, returnedAt: null }, _sum: { quantity: true } });
      if ((allocated._sum.quantity ?? 0) > data.quantity) throw errors.conflict(`Stok, tahsis edilmiş miktarın (${allocated._sum.quantity}) altına düşürülemez.`);
      await tx.equipment.update({ where: { id: rows[0].id }, data });
      id = rows[0].id;
    } else {
      id = (await tx.equipment.create({ data: { ...data, eventId: event.id }, select: { id: true } })).id;
    }
    await audit(tx, actor, event.id, equipmentId ? "equipment.update" : "equipment.create", "Equipment", id, { name: data.name, quantity: data.quantity });
    return { id };
  });
}

const allocationSchema = z
  .object({
    equipmentId: z.uuid(),
    teamId: optionalUuid.default(null),
    userId: optionalUuid.default(null),
    quantity: z.coerce.number().int().min(1).max(1000),
    note: z.string().trim().max(300).default(""),
  })
  .refine((v) => !!v.teamId !== !!v.userId, { message: "Takım veya kişiden birini seçin.", path: ["teamId"] });

export async function allocateEquipment(actor: Actor, eventId: string, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(allocationSchema, input);
  return db.$transaction(async (tx) => {
    // Stok satırı kilitlenir: aynı ekipman için eşzamanlı tahsisler sırayla işlenir.
    const rows = await tx.$queryRaw<{ id: string; quantity: number; name: string }[]>`
      SELECT "id", "quantity", "name" FROM "Equipment" WHERE "id" = ${data.equipmentId}::uuid AND "eventId" = ${event.id}::uuid FOR UPDATE`;
    const equipment = rows[0];
    if (!equipment) throw errors.notFound("Ekipman bulunamadı.");
    if (data.teamId && !(await tx.team.count({ where: { id: data.teamId, eventId: event.id, isActive: true } }))) throw errors.notFound("Takım bulunamadı.");
    if (data.userId && !(await tx.eventMember.count({ where: { userId: data.userId, eventId: event.id, isActive: true } }))) throw errors.notFound("Kişi bulunamadı.");
    const used = (await tx.equipmentAllocation.aggregate({ where: { equipmentId: equipment.id, returnedAt: null }, _sum: { quantity: true } }))._sum.quantity ?? 0;
    const available = equipment.quantity - used;
    if (data.quantity > available) throw errors.conflict(`Yeterli stok yok: ${equipment.name} için kullanılabilir adet ${available}.`);
    const allocation = await tx.equipmentAllocation.create({ data: { equipmentId: equipment.id, teamId: data.teamId, userId: data.userId, quantity: data.quantity, note: data.note }, select: { id: true } });
    await audit(tx, actor, event.id, "equipment.allocate", "EquipmentAllocation", allocation.id, { equipment: equipment.name, quantity: data.quantity });
    return allocation;
  });
}

export async function returnEquipment(actor: Actor, eventId: string, allocationId: string) {
  const event = await loadWritable(actor, eventId);
  await db.$transaction(async (tx) => {
    const updated = await tx.equipmentAllocation.updateMany({
      where: { id: uuid(allocationId), returnedAt: null, equipment: { eventId: event.id } },
      data: { returnedAt: new Date() },
    });
    if (!updated.count) throw errors.conflict("Tahsis bulunamadı veya zaten iade edildi.");
    await audit(tx, actor, event.id, "equipment.return", "EquipmentAllocation", allocationId);
  });
}

// ───────────── Çalışma alanları ─────────────

const workspaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  capacity: z.coerce.number().int().min(1).max(1000),
  notes: z.string().trim().max(300).default(""),
});

export async function saveWorkspace(actor: Actor, eventId: string, workspaceId: string | null, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(workspaceSchema, input);
  return db.$transaction(async (tx) => {
    let id: string;
    if (workspaceId) {
      const ws = await tx.workspace.findFirst({ where: { id: uuid(workspaceId), eventId: event.id }, select: { id: true } });
      if (!ws) throw errors.notFound("Çalışma alanı bulunamadı.");
      const occupants = await tx.teamMember.count({ where: { isActive: true, team: { workspaceId: ws.id, isActive: true } } });
      if (occupants > data.capacity) throw errors.conflict(`Kapasite, yerleşik kişi sayısının (${occupants}) altına düşürülemez.`);
      await tx.workspace.update({ where: { id: ws.id }, data });
      id = ws.id;
    } else {
      id = (await tx.workspace.create({ data: { ...data, eventId: event.id }, select: { id: true } })).id;
    }
    await audit(tx, actor, event.id, workspaceId ? "workspace.update" : "workspace.create", "Workspace", id, data);
    return { id };
  });
}

export async function assignTeamWorkspace(actor: Actor, eventId: string, teamId: string, workspaceId: string | null) {
  const event = await loadWritable(actor, eventId);
  await db.$transaction(async (tx) => {
    const team = await tx.team.findFirst({ where: { id: uuid(teamId, "Takım bulunamadı."), eventId: event.id, isActive: true }, select: { id: true, name: true, _count: { select: { members: { where: { isActive: true } } } } } });
    if (!team) throw errors.notFound("Takım bulunamadı.");
    if (workspaceId) {
      const rows = await tx.$queryRaw<{ id: string; capacity: number; name: string }[]>`
        SELECT "id", "capacity", "name" FROM "Workspace" WHERE "id" = ${uuid(workspaceId)}::uuid AND "eventId" = ${event.id}::uuid FOR UPDATE`;
      const ws = rows[0];
      if (!ws) throw errors.notFound("Çalışma alanı bulunamadı.");
      const occupants = await tx.teamMember.count({ where: { isActive: true, team: { workspaceId: ws.id, isActive: true, id: { not: team.id } } } });
      if (occupants + team._count.members > ws.capacity) {
        throw errors.conflict(`${ws.name} kapasitesi yetersiz (${occupants}/${ws.capacity} dolu, takım ${team._count.members} kişi).`);
      }
    }
    await tx.team.update({ where: { id: team.id }, data: { workspaceId } });
    await audit(tx, actor, event.id, "workspace.assign", "Team", team.id, { workspaceId });
  });
}

// ───────────── İkram planı ─────────────

const cateringSchema = z.object({
  servedAt: z.iso.datetime({ offset: true }),
  meal: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).default(""),
  headcount: z.coerce.number().int().min(0).max(10_000),
  estimatedCost: money.default(0),
  supplier: z.string().trim().max(120).default(""),
});

export async function saveCatering(actor: Actor, eventId: string, planId: string | null, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(cateringSchema, input);
  const values = { ...data, servedAt: new Date(data.servedAt), estimatedCost: new Prisma.Decimal(data.estimatedCost) };
  return db.$transaction(async (tx) => {
    let id: string;
    if (planId) {
      const updated = await tx.cateringPlan.updateMany({ where: { id: uuid(planId), eventId: event.id }, data: values });
      if (!updated.count) throw errors.notFound("Plan bulunamadı.");
      id = planId;
    } else {
      id = (await tx.cateringPlan.create({ data: { ...values, eventId: event.id }, select: { id: true } })).id;
    }
    await audit(tx, actor, event.id, planId ? "catering.update" : "catering.create", "CateringPlan", id, { meal: data.meal, headcount: data.headcount });
    return { id };
  });
}

export async function deleteCatering(actor: Actor, eventId: string, planId: string) {
  const event = await loadWritable(actor, eventId);
  await db.$transaction(async (tx) => {
    const deleted = await tx.cateringPlan.deleteMany({ where: { id: uuid(planId), eventId: event.id } });
    if (!deleted.count) throw errors.notFound("Plan bulunamadı.");
    await audit(tx, actor, event.id, "catering.delete", "CateringPlan", planId);
  });
}

/** İkram için önerilen kişi sayısı: aktif katılımcı + görevli (organizatör, eğitmen, jüri). */
export async function suggestedHeadcount(eventId: string) {
  const members = await db.eventMember.findMany({ where: { eventId, isActive: true }, select: { userId: true }, distinct: ["userId"] });
  return members.length;
}

// ───────────── Organizatör görevleri ─────────────

const taskSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).default(""),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).default("TODO"),
  dueAt: z.preprocess((v) => (v === "" ? null : v), z.iso.datetime({ offset: true }).nullable().default(null)),
  assigneeId: optionalUuid.default(null),
});

export async function saveOrganizerTask(actor: Actor, eventId: string, taskId: string | null, input: unknown) {
  const event = await loadWritable(actor, eventId);
  const data = parseInput(taskSchema, input);
  return db.$transaction(async (tx) => {
    // Görev yalnızca bu etkinliğin aktif organizatörüne atanabilir.
    if (data.assigneeId && !(await tx.eventMember.count({ where: { eventId: event.id, userId: data.assigneeId, role: "ORGANIZER", isActive: true } }))) {
      throw errors.validation("Görev yalnızca etkinliğin organizatörlerine atanabilir.", { assigneeId: ["Geçersiz kişi."] });
    }
    const values = { ...data, dueAt: data.dueAt ? new Date(data.dueAt) : null };
    let id: string;
    if (taskId) {
      const updated = await tx.organizerTask.updateMany({ where: { id: uuid(taskId), eventId: event.id }, data: values });
      if (!updated.count) throw errors.notFound("Görev bulunamadı.");
      id = taskId;
    } else {
      id = (await tx.organizerTask.create({ data: { ...values, eventId: event.id, createdById: actor.userId }, select: { id: true } })).id;
    }
    await audit(tx, actor, event.id, taskId ? "orgTask.update" : "orgTask.create", "OrganizerTask", id, { title: data.title, status: data.status, assigneeId: data.assigneeId });
    return { id };
  });
}

export async function deleteOrganizerTask(actor: Actor, eventId: string, taskId: string) {
  const event = await loadWritable(actor, eventId);
  await db.$transaction(async (tx) => {
    const deleted = await tx.organizerTask.deleteMany({ where: { id: uuid(taskId), eventId: event.id } });
    if (!deleted.count) throw errors.notFound("Görev bulunamadı.");
    await audit(tx, actor, event.id, "orgTask.delete", "OrganizerTask", taskId);
  });
}

/** Organizasyon sekmesi için tek seferde tüm veriler. */
export async function getOrganizationOverview(actor: Actor, eventId: string) {
  const id = uuid(eventId, "Etkinlik bulunamadı.");
  assertEventPermission(actor, id, "organization.manage");
  const [equipment, workspaces, teams, catering, tasks, organizers, members, headcount] = await Promise.all([
    db.equipment.findMany({
      where: { eventId: id },
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, kind: true, quantity: true, notes: true,
        allocations: { orderBy: { allocatedAt: "desc" }, select: { id: true, quantity: true, note: true, allocatedAt: true, returnedAt: true, team: { select: { name: true } }, user: { select: { fullName: true } } } },
      },
    }),
    db.workspace.findMany({ where: { eventId: id }, orderBy: { name: "asc" }, select: { id: true, name: true, capacity: true, notes: true } }),
    db.team.findMany({ where: { eventId: id, isActive: true }, orderBy: { number: "asc" }, select: { id: true, name: true, number: true, workspaceId: true, _count: { select: { members: { where: { isActive: true } } } } } }),
    db.cateringPlan.findMany({ where: { eventId: id }, orderBy: { servedAt: "asc" } }),
    db.organizerTask.findMany({ where: { eventId: id }, orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }], select: { id: true, title: true, description: true, status: true, dueAt: true, assignee: { select: { id: true, fullName: true } } } }),
    db.eventMember.findMany({ where: { eventId: id, role: "ORGANIZER", isActive: true }, select: { user: { select: { id: true, fullName: true } } } }),
    db.eventMember.findMany({ where: { eventId: id, isActive: true }, select: { user: { select: { id: true, fullName: true } } }, distinct: ["userId"], orderBy: { user: { fullName: "asc" } } }),
    suggestedHeadcount(id),
  ]);
  const occupancy = new Map<string, number>();
  for (const t of teams) if (t.workspaceId) occupancy.set(t.workspaceId, (occupancy.get(t.workspaceId) ?? 0) + t._count.members);
  return {
    equipment: equipment.map((e) => ({ ...e, allocated: e.allocations.filter((a) => !a.returnedAt).reduce((s, a) => s + a.quantity, 0) })),
    workspaces: workspaces.map((w) => ({ ...w, occupied: occupancy.get(w.id) ?? 0 })),
    teams: teams.map((t) => ({ id: t.id, name: t.name, number: t.number, workspaceId: t.workspaceId, size: t._count.members })),
    catering: catering.map((c) => ({ ...c, estimatedCost: n(c.estimatedCost) })),
    tasks,
    organizers: organizers.map((o) => o.user),
    members: members.map((m) => m.user),
    headcount,
  };
}
