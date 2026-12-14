import "server-only";
import { z } from "zod";
import QRCode from "qrcode";
import { degrees, rgb } from "pdf-lib";
import type { CertificateKind } from "@/generated/prisma/enums";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { emailTemplates } from "@/server/email/templates";
import { getEnv } from "@/server/env";
import { createPdf, drawCentered, hexToRgb, wrapText } from "@/server/pdf";
import { formatDate } from "@/lib/format";
import { parseEventSettings } from "../events/event-settings";
import { getAttendanceReport } from "../training/attendance.service";
import { notifyUsers } from "../notifications/notifications.service";
import {
  CERTIFICATE_KIND_LABELS,
  DEFAULT_CERTIFICATE_TEMPLATES,
  formatHours,
  generateCertificateNumber,
  isCertificateNumber,
  renderCertificateText,
  unknownPlaceholders,
  type CertificateVars,
} from "./certificates.rules";

/**
 * Sertifika ve belgeler (madde 16, kabul testi 22).
 *  - Uygunluk etkinlik ayarlarından hesaplanır (devam eşiği, teslim, jüri değerlendirme sayısı, dondurulmuş ödül sonuçları).
 *  - Belge düzenlenirken metin dondurulur; şablon sonradan değişse de düzenlenmiş belge değişmez.
 *  - Kişi başına tür (ödülde kategori) başına tek GEÇERLİ belge: kısmi benzersiz indeks + advisory lock.
 *  - İptal edilen belge doğrulamada "geçersiz" görünür ve sahibi tarafından indirilemez.
 */

const KINDS = ["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "AWARD"] as const;
const url = (path: string) => `${getEnv().APP_URL}${path}`;

async function loadEvent(client: Db, eventId: string) {
  const parsed = z.uuid().safeParse(eventId);
  if (!parsed.success) throw errors.notFound("Etkinlik bulunamadı.");
  const event = await client.event.findUnique({ where: { id: parsed.data }, select: { id: true, name: true, year: true, slug: true, status: true, settings: true } });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  return { ...event, config: parseEventSettings(event.settings) };
}

// ───────────── Şablonlar ─────────────

export async function getTemplates(eventId: string) {
  const saved = await db.certificateTemplate.findMany({ where: { eventId } });
  return KINDS.map((kind) => {
    const t = saved.find((s) => s.kind === kind);
    return {
      kind,
      label: CERTIFICATE_KIND_LABELS[kind],
      id: t?.id ?? null,
      title: t?.title ?? DEFAULT_CERTIFICATE_TEMPLATES[kind].title,
      body: t?.body ?? DEFAULT_CERTIFICATE_TEMPLATES[kind].body,
      signatoryName: t?.signatoryName ?? "",
      signatoryTitle: t?.signatoryTitle ?? "Etkinlik Koordinatörü",
      accentColor: t?.accentColor ?? "#0F766E",
      isDefault: !t,
    };
  });
}

const templateSchema = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(10).max(2000),
  signatoryName: z.string().trim().min(3, "İmzalayan kişi adı gerekli.").max(120),
  signatoryTitle: z.string().trim().min(2).max(120),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Renk #RRGGBB biçiminde olmalı."),
});

export async function saveTemplate(actor: Actor, eventId: string, kind: string, input: unknown) {
  const event = await loadEvent(db, eventId);
  assertEventPermission(actor, event.id, "certificate.manage");
  const k = z.enum(KINDS).safeParse(kind);
  if (!k.success) throw errors.notFound("Belge türü bulunamadı.");
  const data = parseInput(templateSchema, input);
  const unknown = unknownPlaceholders(`${data.title} ${data.body}`);
  if (unknown.length) throw errors.validation("Tanımsız yer tutucu.", { body: [`Tanımsız: ${unknown.map((u) => `{${u}}`).join(", ")}`] });
  await db.$transaction(async (tx) => {
    await tx.certificateTemplate.upsert({
      where: { eventId_kind: { eventId: event.id, kind: k.data } },
      create: { eventId: event.id, kind: k.data, ...data, updatedById: actor.userId },
      update: { ...data, updatedById: actor.userId },
    });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "certificate.template", entityType: "CertificateTemplate", entityId: k.data });
  });
}

// ───────────── Uygunluk ─────────────

export interface Candidate {
  userId: string;
  fullName: string;
  kind: CertificateKind;
  awardCategoryId: string | null;
  label: string;
  eligible: boolean;
  reason: string;
  vars: CertificateVars;
  existing: { id: string; number: string; status: "ISSUED" | "REVOKED" } | null;
}

/** Tüm belge türleri için aday listesi ve uygunluk gerekçesi (organizatör ön izlemesi). */
export async function computeCandidates(actor: Actor, eventId: string): Promise<Candidate[]> {
  const event = await loadEvent(db, eventId);
  assertEventPermission(actor, event.id, "certificate.manage");
  const cfg = event.config.certificates;
  const base = { etkinlik: event.name, yil: String(event.year) };
  const now = new Date();
  const candidates: Omit<Candidate, "existing">[] = [];

  // Katılımcı: devam koşulu (ayarlı) ve isteğe bağlı teslim koşulu.
  const attendance = await getAttendanceReport(actor, event.id);
  const submittedTeams = cfg.requireSubmission
    ? new Set((await db.game.findMany({ where: { eventId: event.id, versions: { some: {} } }, select: { teamId: true } })).map((g) => g.teamId))
    : null;
  const memberships = await db.teamMember.findMany({ where: { eventId: event.id, isActive: true }, select: { userId: true, teamId: true } });
  const teamOf = new Map(memberships.map((m) => [m.userId, m.teamId]));
  for (const row of attendance.rows) {
    let eligible = true;
    const reasons: string[] = [];
    if (cfg.requireAttendance && !row.meetsRequirement) {
      eligible = false;
      reasons.push(`devam %${row.ratePercent ?? 0} < %${attendance.minRatePercent}`);
    } else if (cfg.requireAttendance) reasons.push(`devam %${row.ratePercent ?? "—"}`);
    if (submittedTeams) {
      const team = teamOf.get(row.userId);
      if (!team || !submittedTeams.has(team)) {
        eligible = false;
        reasons.push("takımın oyun teslimi yok");
      } else reasons.push("teslim var");
    }
    candidates.push({ userId: row.userId, fullName: row.fullName, kind: "PARTICIPANT", awardCategoryId: null, label: "Katılımcı", eligible, reason: reasons.join(", ") || "koşul yok", vars: { ...base, ad: row.fullName } });
  }

  // Eğitmen / yardımcı eğitmen: bitmiş, iptal edilmemiş eğitimlerdeki görev süresi.
  const staff = await db.trainingStaff.findMany({
    where: { session: { eventId: event.id, status: "SCHEDULED", endsAt: { lte: now } } },
    select: { userId: true, role: true, session: { select: { plannedMinutes: true } }, payout: { select: { minutes: true } }, user: { select: { fullName: true } } },
  });
  const staffTotals = new Map<string, { fullName: string; kind: CertificateKind; minutes: number }>();
  for (const s of staff) {
    const kind: CertificateKind = s.role === "INSTRUCTOR" ? "INSTRUCTOR" : "ASSISTANT_INSTRUCTOR";
    const key = `${s.userId}:${kind}`;
    const prev = staffTotals.get(key) ?? { fullName: s.user.fullName, kind, minutes: 0 };
    prev.minutes += s.payout?.minutes ?? s.session.plannedMinutes; // onaylı süre varsa o kullanılır
    staffTotals.set(key, prev);
  }
  for (const [key, t] of staffTotals) {
    const userId = key.split(":")[0]!;
    candidates.push({ userId, fullName: t.fullName, kind: t.kind, awardCategoryId: null, label: CERTIFICATE_KIND_LABELS[t.kind], eligible: t.minutes > 0, reason: `${formatHours(t.minutes)} saat`, vars: { ...base, ad: t.fullName, saat: formatHours(t.minutes) } });
  }

  // Jüri: en az N gönderilmiş değerlendirme.
  const jurors = await db.eventMember.findMany({ where: { eventId: event.id, role: "JURY", isActive: true }, select: { userId: true, user: { select: { fullName: true } } } });
  const evalCounts = new Map(
    (await db.juryEvaluation.groupBy({ by: ["juryId"], where: { eventId: event.id, status: "SUBMITTED" }, _count: { _all: true } })).map((r) => [r.juryId, r._count._all]),
  );
  for (const j of jurors) {
    const count = evalCounts.get(j.userId) ?? 0;
    candidates.push({ userId: j.userId, fullName: j.user.fullName, kind: "JURY", awardCategoryId: null, label: "Jüri", eligible: count >= cfg.juryMinEvaluations, reason: `${count} değerlendirme (en az ${cfg.juryMinEvaluations})`, vars: { ...base, ad: j.user.fullName } });
  }

  // Ödül: yalnızca açıklanmış (dondurulmuş) sonuçlardan, kazanan oyunun takım üyelerine.
  const jam = await db.gameJam.findUnique({ where: { eventId: event.id }, select: { resultsPublishedAt: true } });
  if (jam?.resultsPublishedAt) {
    const categories = await db.awardCategory.findMany({
      where: { eventId: event.id },
      orderBy: { order: "asc" },
      select: {
        id: true, name: true, winners: true,
        results: { orderBy: { rank: "asc" }, select: { rank: true, game: { select: { title: true, team: { select: { members: { where: { isActive: true }, select: { userId: true, user: { select: { fullName: true } } } } } } } } } },
      },
    });
    for (const cat of categories) {
      for (const r of cat.results.filter((x) => x.rank <= cat.winners)) {
        for (const m of r.game.team.members) {
          candidates.push({
            userId: m.userId, fullName: m.user.fullName, kind: "AWARD", awardCategoryId: cat.id, label: `Ödül: ${cat.name} (${r.rank}.)`, eligible: true,
            reason: `"${r.game.title}" ${r.rank}.`, vars: { ...base, ad: m.user.fullName, odul: cat.name, sira: String(r.rank), oyun: r.game.title },
          });
        }
      }
    }
  }

  const existing = await db.certificate.findMany({
    where: { eventId: event.id },
    orderBy: { issuedAt: "desc" },
    select: { id: true, number: true, status: true, userId: true, kind: true, awardCategoryId: true },
  });
  return candidates.map((c) => {
    const matches = existing.filter((e) => e.userId === c.userId && e.kind === c.kind && (e.awardCategoryId ?? null) === c.awardCategoryId);
    const current = matches.find((e) => e.status === "ISSUED") ?? matches[0] ?? null;
    return { ...c, existing: current && { id: current.id, number: current.number, status: current.status } };
  });
}

// ───────────── Düzenleme ve iptal ─────────────

async function createCertificate(tx: Db, actor: Actor, event: Awaited<ReturnType<typeof loadEvent>>, c: Candidate) {
  const templates = await getTemplates(event.id);
  const t = templates.find((x) => x.kind === c.kind)!;
  if (!t.signatoryName) throw errors.conflict(`"${t.label}" şablonunda imzalayan kişi tanımlı değil.`);
  // Aynı kişi/tür/kategori için geçerli belge varsa yenisi oluşturulmaz (indeks de engeller).
  const exists = await tx.certificate.count({ where: { eventId: event.id, userId: c.userId, kind: c.kind, awardCategoryId: c.awardCategoryId, status: "ISSUED" } });
  if (exists) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = generateCertificateNumber(event.year);
    const clash = await tx.certificate.count({ where: { number } });
    if (clash) continue;
    return tx.certificate.create({
      data: {
        eventId: event.id,
        templateId: t.id,
        userId: c.userId,
        kind: c.kind,
        awardCategoryId: c.awardCategoryId,
        number,
        recipientName: c.fullName,
        title: renderCertificateText(t.title, c.vars),
        body: renderCertificateText(t.body, c.vars),
        signatoryName: t.signatoryName,
        signatoryTitle: t.signatoryTitle,
        accentColor: t.accentColor,
        issuedById: actor.userId,
      },
      select: { id: true, number: true, userId: true, title: true },
    });
  }
  throw errors.conflict("Belge numarası üretilemedi, tekrar deneyin.");
}

const issueSchema = z.object({
  kinds: z.array(z.enum(KINDS)).min(1, "En az bir belge türü seçin."),
});

/** Uygun ve henüz geçerli belgesi olmayan herkese belge düzenler (tekrar çalıştırmak güvenlidir). */
export async function issueEligible(actor: Actor, eventId: string, input: unknown) {
  const event = await loadEvent(db, eventId);
  assertEventPermission(actor, event.id, "certificate.manage");
  const { kinds } = parseInput(issueSchema, input);
  const candidates = (await computeCandidates(actor, event.id)).filter((c) => c.eligible && kinds.includes(c.kind) && c.existing?.status !== "ISSUED");

  const issued = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`certificates:${event.id}`}))`;
      const out = [];
      for (const c of candidates) {
        const cert = await createCertificate(tx, actor, event, c);
        if (cert) out.push(cert);
      }
      for (const cert of out) {
        await notifyUsers(tx, [cert.userId], {
          eventId: event.id,
          kind: "certificate",
          title: `Belgeniz hazır: ${cert.title}`,
          link: "/panel/belgeler",
          dedupeKey: `certificate:${cert.id}`,
          email: (u) =>
            emailTemplates.certificateIssued({
              eventName: event.name,
              fullName: u.fullName,
              title: cert.title,
              link: url("/panel/belgeler"),
              verifyLink: url(`/belge/${cert.number}`),
            }),
        });
      }
      await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "certificate.issueEligible", entityType: "Event", entityId: event.id, metadata: { kinds, issued: out.length } });
      return out;
    },
    { timeout: 60_000 },
  );
  return { issued: issued.length };
}

const revokeSchema = z.object({ reason: z.string().trim().min(5, "İptal gerekçesi en az 5 karakter olmalı.").max(500) });

export async function revokeCertificate(actor: Actor, eventId: string, certificateId: string, input: unknown) {
  const event = await loadEvent(db, eventId);
  assertEventPermission(actor, event.id, "certificate.manage");
  const id = z.uuid().safeParse(certificateId);
  if (!id.success) throw errors.notFound("Belge bulunamadı.");
  const { reason } = parseInput(revokeSchema, input);
  await db.$transaction(async (tx) => {
    const updated = await tx.certificate.updateMany({
      where: { id: id.data, eventId: event.id, status: "ISSUED" },
      data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.userId, revokeReason: reason },
    });
    if (!updated.count) throw errors.conflict("Belge bulunamadı veya zaten iptal edilmiş.");
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "certificate.revoke", entityType: "Certificate", entityId: id.data, metadata: { reason } });
  });
}

export async function listEventCertificates(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "certificate.manage");
  return db.certificate.findMany({
    where: { eventId },
    orderBy: [{ status: "asc" }, { issuedAt: "desc" }],
    select: { id: true, number: true, kind: true, title: true, recipientName: true, status: true, issuedAt: true, revokedAt: true, revokeReason: true, awardCategory: { select: { name: true } } },
  });
}

/** Kullanıcının tüm etkinliklerdeki belgeleri (geçmiş belgeler dahil). */
export function listMyCertificates(actor: Actor) {
  return db.certificate.findMany({
    where: { userId: actor.userId },
    orderBy: { issuedAt: "desc" },
    select: { id: true, number: true, kind: true, title: true, status: true, issuedAt: true, revokedAt: true, event: { select: { name: true, year: true } } },
  });
}

// ───────────── Doğrulama ve PDF ─────────────

/**
 * Herkese açık doğrulama. Yalnızca belgenin üzerinde zaten yazan bilgiler döner (ad, başlık, etkinlik, tarih);
 * iptal gerekçesi ve kişinin başka verileri gösterilmez.
 */
export async function verifyCertificate(number: string) {
  const normalized = number.trim().toUpperCase();
  if (!isCertificateNumber(normalized)) return null;
  const cert = await db.certificate.findUnique({
    where: { number: normalized },
    select: { number: true, kind: true, title: true, recipientName: true, status: true, issuedAt: true, revokedAt: true, event: { select: { name: true, year: true, slug: true } } },
  });
  if (!cert) return null;
  return { ...cert, valid: cert.status === "ISSUED", kindLabel: CERTIFICATE_KIND_LABELS[cert.kind] };
}

/**
 * PDF: belgenin sahibi veya o etkinliğin belge yöneticisi indirebilir; diğer herkes 404.
 * İptal edilmiş belge sahibine verilmez (kabul testi 22); yönetici "İPTAL" damgalı kopyayı görür.
 */
export async function getCertificatePdf(actor: Actor, number: string): Promise<{ buffer: Buffer; fileName: string }> {
  const normalized = number.trim().toUpperCase();
  if (!isCertificateNumber(normalized)) throw errors.notFound("Belge bulunamadı.");
  const cert = await db.certificate.findUnique({ where: { number: normalized }, include: { event: { select: { name: true, year: true } } } });
  if (!cert) throw errors.notFound("Belge bulunamadı.");
  const manager = hasEventPermission(actor, cert.eventId, "certificate.manage");
  if (cert.userId !== actor.userId && !manager) throw errors.notFound("Belge bulunamadı.");
  if (cert.status === "REVOKED" && !manager) throw errors.conflict("Bu belge iptal edilmiştir ve geçersizdir.");
  return { buffer: await renderCertificatePdf(cert), fileName: `${cert.number}.pdf` };
}

async function renderCertificatePdf(cert: {
  number: string; title: string; body: string; recipientName: string; signatoryName: string; signatoryTitle: string;
  accentColor: string; issuedAt: Date; status: string; event: { name: string; year: number };
}) {
  const { doc, font } = await createPdf(`${cert.title} — ${cert.recipientName}`);
  const page = doc.addPage([841.89, 595.28]); // A4 yatay
  const accent = hexToRgb(cert.accentColor);
  const w = page.getWidth();
  const h = page.getHeight();

  page.drawRectangle({ x: 24, y: 24, width: w - 48, height: h - 48, borderColor: accent, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: w - 68, height: h - 68, borderColor: accent, borderWidth: 0.6 });
  page.drawRectangle({ x: 34, y: h - 70, width: w - 68, height: 36, color: accent });
  drawCentered(page, `${cert.event.name}`.toLocaleUpperCase("tr-TR"), h - 57, font, 13, rgb(1, 1, 1));

  drawCentered(page, cert.title, h - 150, font, 34, accent);
  drawCentered(page, cert.recipientName, h - 215, font, 28);
  page.drawLine({ start: { x: w / 2 - 180, y: h - 225 }, end: { x: w / 2 + 180, y: h - 225 }, thickness: 0.8, color: accent });

  const lines = wrapText(cert.body, font, 14, w - 220);
  lines.forEach((line, i) => drawCentered(page, line, h - 265 - i * 22, font, 14, rgb(0.2, 0.2, 0.24)));

  // İmza alanı
  page.drawLine({ start: { x: w - 300, y: 120 }, end: { x: w - 110, y: 120 }, thickness: 0.6, color: rgb(0.3, 0.3, 0.3) });
  const sigX = (text: string, size: number) => w - 205 - font.widthOfTextAtSize(text, size) / 2;
  page.drawText(cert.signatoryName, { x: sigX(cert.signatoryName, 12), y: 102, size: 12, font });
  page.drawText(cert.signatoryTitle, { x: sigX(cert.signatoryTitle, 10), y: 87, size: 10, font, color: rgb(0.35, 0.35, 0.4) });

  // Doğrulama: QR + numara
  const verifyUrl = url(`/belge/${cert.number}`);
  const qr = await QRCode.toBuffer(verifyUrl, { type: "png", margin: 1, width: 240, errorCorrectionLevel: "M" });
  const qrImage = await doc.embedPng(qr);
  page.drawImage(qrImage, { x: 70, y: 70, width: 90, height: 90 });
  page.drawText(`Belge no: ${cert.number}`, { x: 170, y: 120, size: 10, font });
  page.drawText(`Düzenlenme: ${formatDate(cert.issuedAt)}`, { x: 170, y: 105, size: 10, font, color: rgb(0.35, 0.35, 0.4) });
  page.drawText(`Doğrulama: ${verifyUrl}`, { x: 170, y: 90, size: 8, font, color: rgb(0.35, 0.35, 0.4) });

  if (cert.status === "REVOKED") {
    page.drawText("İPTAL EDİLDİ — GEÇERSİZ", { x: 150, y: h / 2 - 40, size: 48, font, color: rgb(0.8, 0.1, 0.1), opacity: 0.35, rotate: degrees(20) });
  }
  return Buffer.from(await doc.save());
}
