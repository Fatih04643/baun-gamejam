import "server-only";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { AppError, errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { enforceRateLimit } from "@/server/rate-limit";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { consumeToken, findActiveToken, issueToken, TOKEN_TTL_MS } from "@/server/auth/one-time-tokens";
import { Prisma, type ApplicationStatus } from "@/generated/prisma/client";
import { parseEventSettings } from "../events/event-settings";
import { isAllowedUniversityEmail, isApplicationOpen } from "./applications.rules";
import { buildApplicationSchema, verificationRequestSchema } from "./applications.schemas";

/**
 * Başvuru sahibi tarafı (hesapsız akış):
 *   1. Üniversite e-postası girilir → süreli, tek kullanımlık doğrulama bağlantısı gönderilir.
 *   2. Bağlantı onaylanınca 2 saatlik "başvuru erişim" token'ı HttpOnly çereze yazılır.
 *   3. Bu token ile başvuru oluşturulur, görüntülenir ve başvuru süresi içinde güncellenir.
 * OBS entegrasyonu varsayılmaz; öğrencilik, kurumsal e-posta + transkript incelemesiyle doğrulanır.
 */

const LIMITS = {
  verifyPerEmail: { limit: 3, windowMs: 15 * 60 * 1000 },
  verifyPerIp: { limit: 20, windowMs: 15 * 60 * 1000 },
  submitPerIp: { limit: 20, windowMs: 60 * 60 * 1000 },
};

const DUPLICATE_MESSAGE = "Bu etkinliğe bu öğrenci numarası veya e-posta ile zaten başvuru yapılmış.";

async function loadEvent(slug: string) {
  const event = await db.event.findFirst({
    where: { slug, status: { in: ["PUBLISHED", "ARCHIVED"] } },
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      settings: true,
      decisionsPublishedAt: true,
      phases: { select: { type: true, startsAt: true, endsAt: true } },
    },
  });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  return event;
}

// ───────────────────────── 1–2. E-posta doğrulama ─────────────────────────

export async function requestEmailVerification(eventSlug: string, input: unknown, ipAddress: string): Promise<void> {
  const { email } = parseInput(verificationRequestSchema, input);
  const event = await loadEvent(eventSlug);
  const env = getEnv();

  if (!isAllowedUniversityEmail(email, env.ALLOWED_EMAIL_DOMAINS)) {
    const message = `Yalnızca üniversite e-postasıyla başvurulabilir (@${env.ALLOWED_EMAIL_DOMAINS[0]}).`;
    throw errors.validation(message, { email: [message] });
  }

  await enforceRateLimit(`verify:ip:${ipAddress}`, LIMITS.verifyPerIp);
  await enforceRateLimit(`verify:email:${email}`, LIMITS.verifyPerEmail);

  const existing = await db.application.findUnique({
    where: { eventId_email: { eventId: event.id, email } },
    select: { id: true },
  });
  // Başvuru kapalıysa yalnızca mevcut başvurusu olanlara (sonuç takibi için) bağlantı gönderilir.
  // Yanıt her iki durumda aynıdır; böylece kimin başvurduğu dışarıdan anlaşılamaz.
  if (!isApplicationOpen(event) && !existing) return;

  await db.$transaction(async (tx) => {
    const raw = await issueToken(tx, {
      purpose: "EMAIL_VERIFICATION",
      email,
      eventId: event.id,
      applicationId: existing?.id,
      ttlMs: TOKEN_TTL_MS.EMAIL_VERIFICATION,
    });
    await enqueueEmail(tx, {
      to: email,
      eventId: event.id,
      content: emailTemplates.verifyEmail({
        eventName: event.name,
        link: `${env.APP_URL}/basvuru/dogrula?token=${encodeURIComponent(raw)}`,
        minutes: TOKEN_TTL_MS.EMAIL_VERIFICATION / 60000,
      }),
    });
  });
}

/** Doğrulama bağlantısını tüketir ve başvuru erişim token'ı üretir. */
export async function verifyApplicantEmail(rawToken: string) {
  return db.$transaction(async (tx) => {
    const token = await consumeToken(tx, rawToken, "EMAIL_VERIFICATION");
    if (!token.eventId) throw errors.validation("Bağlantı geçersiz.");
    const event = await tx.event.findUniqueOrThrow({ where: { id: token.eventId }, select: { slug: true } });
    const existing = await tx.application.findUnique({
      where: { eventId_email: { eventId: token.eventId, email: token.email } },
      select: { id: true },
    });
    const accessToken = await issueToken(tx, {
      purpose: "APPLICATION_ACCESS",
      email: token.email,
      eventId: token.eventId,
      applicationId: existing?.id,
      ttlMs: TOKEN_TTL_MS.APPLICATION_ACCESS,
    });
    return { accessToken, eventSlug: event.slug, maxAgeSeconds: TOKEN_TTL_MS.APPLICATION_ACCESS / 1000 };
  });
}

export interface ApplicantContext {
  email: string;
  eventId: string;
  applicationId: string | null;
}

/** Çerezdeki erişim token'ını çözer; yalnızca token'ın verildiği etkinlik için geçerlidir. */
export async function getApplicantContext(rawAccess: string | undefined, eventId: string): Promise<ApplicantContext | null> {
  const token = await findActiveToken(db, rawAccess, "APPLICATION_ACCESS");
  if (!token || token.eventId !== eventId) return null;
  const application = await db.application.findUnique({
    where: { eventId_email: { eventId, email: token.email } },
    select: { id: true },
  });
  return { email: token.email, eventId, applicationId: application?.id ?? null };
}

// ───────────────────────── 3. Başvuru formu ─────────────────────────

/** Başvuru sahibine gösterilecek durum: sonuçlar açıklanana kadar karar gizlidir. */
export function applicantVisibleStatus(
  status: ApplicationStatus,
  decisionsPublishedAt: Date | null,
): ApplicationStatus | "IN_REVIEW" {
  if (status === "WITHDRAWN") return status;
  return decisionsPublishedAt ? status : "IN_REVIEW";
}

export async function getApplicationPageData(eventSlug: string, rawAccess: string | undefined) {
  const event = await loadEvent(eventSlug);
  const context = await getApplicantContext(rawAccess, event.id);
  const settings = parseEventSettings(event.settings);

  const [fieldConfigs, faculties, application] = await Promise.all([
    db.applicationFieldConfig.findMany({ where: { eventId: event.id, isEnabled: true }, orderBy: { order: "asc" } }),
    db.faculty.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        departments: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } },
      },
    }),
    context?.applicationId
      ? db.application.findUnique({
          where: { id: context.applicationId },
          include: {
            faculty: { select: { name: true } },
            department: { select: { name: true } },
            transcript: { select: { originalName: true, sizeBytes: true } },
            invitation: { select: { status: true, expiresAt: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  const open = isApplicationOpen(event);
  return {
    event: { id: event.id, slug: event.slug, name: event.name },
    isOpen: open,
    context,
    fieldConfigs,
    faculties,
    transcriptMaxMb: settings.uploads.transcriptMaxMb,
    application: application
      ? {
          ...application,
          gpa: application.gpa.toString(),
          computedScore: undefined,
          decisionReason: undefined,
          visibleStatus: applicantVisibleStatus(application.status, event.decisionsPublishedAt),
          canEdit: open && application.status === "SUBMITTED",
        }
      : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Başvuru oluşturur veya (aynı e-postayla daha önce başvurulmuşsa ve karar verilmemişse) günceller.
 * Mükerrer başvuru hem uygulamada hem veritabanı benzersizlik kısıtıyla engellenir (kabul testi 01).
 */
export async function submitApplication(
  eventSlug: string,
  rawAccess: string | undefined,
  input: Record<string, unknown>,
  transcript: File | null,
  ipAddress: string,
) {
  const event = await loadEvent(eventSlug);
  const context = await getApplicantContext(rawAccess, event.id);
  if (!context) throw errors.unauthenticated("E-posta doğrulamanızın süresi doldu. Lütfen tekrar doğrulayın.");
  if (!isApplicationOpen(event)) throw errors.conflict("Başvuru dönemi kapalı.");
  await enforceRateLimit(`apply:ip:${ipAddress}`, LIMITS.submitPerIp);

  const configs = await db.applicationFieldConfig.findMany({ where: { eventId: event.id } });
  const data = parseInput(buildApplicationSchema(configs), input);

  const department = await db.department.findFirst({
    where: { id: data.departmentId, facultyId: data.facultyId, isActive: true },
    select: { id: true },
  });
  if (!department) throw errors.validation("Bölüm seçilen fakülteye ait değil.", { departmentId: ["Geçerli bir bölüm seçin."] });

  const settings = parseEventSettings(event.settings);
  const hasFile = !!transcript && transcript.size > 0;
  const file = hasFile
    ? await validateUpload(transcript, {
        maxBytes: settings.uploads.transcriptMaxMb * 1024 * 1024,
        allowed: ["pdf"],
        field: "transcript",
      })
    : null;

  const previouslyRejectedCount = await db.application.count({
    where: { studentNumber: data.studentNumber, status: "REJECTED", eventId: { not: event.id } },
  });

  const { extra, ...fields } = data;
  const values = {
    fullName: fields.fullName,
    studentNumber: fields.studentNumber,
    phone: fields.phone,
    facultyId: fields.facultyId,
    departmentId: fields.departmentId,
    classYear: fields.classYear,
    gpa: new Prisma.Decimal(fields.gpa.toFixed(2)),
    category: fields.category,
    githubUrl: fields.githubUrl ?? null,
    portfolioUrl: fields.portfolioUrl ?? null,
    experience: fields.experience ?? null,
    technologies: fields.technologies ?? null,
    motivation: fields.motivation ?? null,
    extraAnswers: extra as Prisma.InputJsonValue,
    previouslyRejectedCount,
  };

  const env = getEnv();
  const trackLink = `${env.APP_URL}/etkinlik/${event.slug}/basvuru`;
  let discardNewFile: (() => Promise<void>) | null = null;
  let oldFileKey: string | null = null;

  try {
    const result = await db.$transaction(async (tx) => {
      const existing = await tx.application.findUnique({
        where: { eventId_email: { eventId: event.id, email: context.email } },
        include: { transcript: { select: { id: true, storageKey: true } } },
      });

      // ── Güncelleme ──
      if (existing) {
        if (existing.status !== "SUBMITTED") throw errors.conflict("Değerlendirilmiş başvurular güncellenemez.");
        let transcriptFileId = existing.transcriptFileId;
        if (file) {
          const stored = await storeFile(tx, file, { purpose: "TRANSCRIPT", visibility: "PRIVATE" });
          discardNewFile = stored.discard;
          transcriptFileId = stored.record.id;
          oldFileKey = existing.transcript.storageKey;
        }
        await tx.application.update({ where: { id: existing.id }, data: { ...values, transcriptFileId } });
        if (file) await tx.storedFile.update({ where: { id: existing.transcript.id }, data: { deletedAt: new Date() } });
        await enqueueEmail(tx, {
          to: context.email,
          eventId: event.id,
          entityType: "Application",
          entityId: existing.id,
          content: emailTemplates.applicationReceived({ eventName: event.name, fullName: values.fullName, trackLink, updated: true }),
        });
        await writeAudit(tx, {
          eventId: event.id,
          action: "application.updated",
          entityType: "Application",
          entityId: existing.id,
          ipAddress,
          metadata: { transcriptReplaced: !!file },
        });
        return { id: existing.id, created: false };
      }

      // ── Yeni başvuru ──
      if (!file) {
        throw errors.validation("Transkript yüklemek zorunludur.", { transcript: ["Transkript (PDF) yükleyin."] });
      }
      const stored = await storeFile(tx, file, { purpose: "TRANSCRIPT", visibility: "PRIVATE" });
      discardNewFile = stored.discard;
      const application = await tx.application.create({
        data: {
          ...values,
          eventId: event.id,
          email: context.email,
          emailVerifiedAt: new Date(),
          transcriptFileId: stored.record.id,
        },
      });
      await tx.authToken.updateMany({
        where: { purpose: "APPLICATION_ACCESS", eventId: event.id, email: context.email, applicationId: null },
        data: { applicationId: application.id },
      });
      await enqueueEmail(tx, {
        to: context.email,
        eventId: event.id,
        entityType: "Application",
        entityId: application.id,
        content: emailTemplates.applicationReceived({ eventName: event.name, fullName: values.fullName, trackLink, updated: false }),
      });
      await writeAudit(tx, {
        eventId: event.id,
        action: "application.submitted",
        entityType: "Application",
        entityId: application.id,
        ipAddress,
        metadata: { category: values.category, previouslyRejectedCount },
      });
      return { id: application.id, created: true };
    });

    if (oldFileKey) await deleteObject(oldFileKey).catch(() => undefined);
    return result;
  } catch (error) {
    // Transaction geri alındıysa diske yazılan yeni dosya da silinir (yetim dosya kalmaz).
    const discard = discardNewFile as (() => Promise<void>) | null;
    if (discard) await discard().catch(() => undefined);
    if (isUniqueViolation(error)) {
      throw errors.validation(DUPLICATE_MESSAGE, { studentNumber: [DUPLICATE_MESSAGE] });
    }
    if (error instanceof AppError) throw error;
    throw error;
  }
}

export async function withdrawApplication(eventSlug: string, rawAccess: string | undefined, ipAddress: string) {
  const event = await loadEvent(eventSlug);
  const context = await getApplicantContext(rawAccess, event.id);
  if (!context?.applicationId) throw errors.unauthenticated("E-posta doğrulamanızın süresi doldu.");
  if (!isApplicationOpen(event)) throw errors.conflict("Başvuru dönemi kapalı.");

  await db.$transaction(async (tx) => {
    const { count } = await tx.application.updateMany({
      where: { id: context.applicationId!, status: "SUBMITTED" },
      data: { status: "WITHDRAWN" },
    });
    if (count !== 1) throw errors.conflict("Bu başvuru geri çekilemez.");
    await writeAudit(tx, {
      eventId: event.id,
      action: "application.withdrawn",
      entityType: "Application",
      entityId: context.applicationId,
      ipAddress,
    });
  });
}
