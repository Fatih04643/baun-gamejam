import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { hasGlobalPermission, type Actor } from "@/server/auth/permissions";
import { EMAIL_TEMPLATE_CATALOG, renderTemplate } from "@/server/email/templates";

/**
 * Yönetilebilir e-posta şablonları (madde 14). Varsayılan metinler kodda kalır; sistem yöneticisi bir şablonun
 * konusunu ve gövdesini {{değişken}} yer tutucularıyla geçersiz kılabilir, pasifleştirerek varsayılana dönebilir.
 * Şablon düz metindir (HTML yok): değişken değerleri e-postada betik/biçim olarak yorumlanmaz.
 */

function assertCanManage(actor: Actor) {
  if (!hasGlobalPermission(actor, "emailTemplate.manage")) throw errors.notFound();
}

function catalogEntry(key: string) {
  const entry = EMAIL_TEMPLATE_CATALOG.find((t) => t.key === key);
  if (!entry) throw errors.notFound("Şablon bulunamadı.");
  return entry;
}

export async function listEmailTemplates(actor: Actor) {
  assertCanManage(actor);
  const overrides = await db.emailTemplateOverride.findMany({
    select: { templateKey: true, subject: true, body: true, isActive: true, updatedAt: true, updatedBy: { select: { fullName: true } } },
  });
  const byKey = new Map(overrides.map((o) => [o.templateKey, o]));
  return EMAIL_TEMPLATE_CATALOG.map((t) => ({ ...t, override: byKey.get(t.key) ?? null }));
}

const schema = z.object({
  subject: z.string().trim().min(3, "Konu en az 3 karakter olmalı.").max(200).refine((v) => !/[\r\n]/.test(v), "Konu tek satır olmalı."),
  body: z.string().trim().min(10, "Metin en az 10 karakter olmalı.").max(10_000),
  isActive: z.boolean().default(true),
});

/** Şablonda katalogda olmayan bir değişken kullanılırsa reddeder (yazım hatası erken yakalanır). */
function unknownVars(text: string, allowed: readonly string[]): string[] {
  const used = [...text.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g)].map((m) => m[1]!);
  return [...new Set(used.filter((v) => !allowed.includes(v)))];
}

export async function saveEmailTemplate(actor: Actor, key: string, input: unknown) {
  assertCanManage(actor);
  const entry = catalogEntry(key);
  const data = parseInput(schema, input);
  const unknown = unknownVars(`${data.subject}\n${data.body}`, entry.vars);
  if (unknown.length) {
    throw errors.validation("Şablonda tanımsız değişken var.", { body: [`Tanımsız: ${unknown.map((v) => `{{${v}}}`).join(", ")}`] });
  }
  await db.$transaction(async (tx) => {
    await tx.emailTemplateOverride.upsert({
      where: { templateKey: key },
      create: { templateKey: key, ...data, updatedById: actor.userId },
      update: { ...data, updatedById: actor.userId },
    });
    await writeAudit(tx, { actorId: actor.userId, action: "emailTemplate.save", entityType: "EmailTemplateOverride", entityId: key, metadata: { isActive: data.isActive } });
  });
}

export async function resetEmailTemplate(actor: Actor, key: string) {
  assertCanManage(actor);
  catalogEntry(key);
  await db.$transaction(async (tx) => {
    await tx.emailTemplateOverride.deleteMany({ where: { templateKey: key } });
    await writeAudit(tx, { actorId: actor.userId, action: "emailTemplate.reset", entityType: "EmailTemplateOverride", entityId: key });
  });
}

/** Örnek değerlerle ön izleme. */
export function previewEmailTemplate(key: string, subject: string, body: string) {
  const entry = catalogEntry(key);
  const sample = Object.fromEntries(entry.vars.map((v) => [v, `‹${v}›`]));
  return { subject: renderTemplate(subject, sample), body: renderTemplate(body, sample) };
}
