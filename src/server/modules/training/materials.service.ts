import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";
import { parseEventSettings } from "../events/event-settings";
import { assertWritable, canTeach, canViewTraining, loadSession } from "./training.access";

/**
 * Eğitim materyalleri, soru-cevap ve eğitim değerlendirmeleri (madde 06).
 * Materyal ekleme ve soru cevaplama yalnızca oturumun görevlisi veya organizatör tarafından yapılır.
 */

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      return ["http:", "https:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, "Geçerli bir http(s) bağlantısı girin.");

const materialSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("NOTE"), title: z.string().trim().min(2).max(150), body: z.string().trim().min(1, "Not boş olamaz.").max(10_000) }),
  z.object({ kind: z.literal("LINK"), title: z.string().trim().min(2).max(150), url: httpUrl }),
  z.object({ kind: z.literal("FILE"), title: z.string().trim().min(2).max(150) }),
]);

export async function getSessionDetail(actor: Actor, eventId: string, sessionId: string) {
  const session = await loadSession(db, eventId, sessionId);
  if (!canViewTraining(actor, eventId, session)) throw errors.notFound("Eğitim bulunamadı.");

  const [full, myFeedback, feedbackStats, myAttendance] = await Promise.all([
    db.trainingSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: {
        staff: { select: { userId: true, role: true, user: { select: { fullName: true } } } },
        materials: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            kind: true,
            title: true,
            body: true,
            url: true,
            createdAt: true,
            author: { select: { fullName: true } },
            file: { select: { id: true, originalName: true, sizeBytes: true } },
          },
        },
        questions: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            body: true,
            answer: true,
            answeredAt: true,
            createdAt: true,
            author: { select: { fullName: true } },
            answeredBy: { select: { fullName: true } },
          },
        },
      },
    }),
    db.trainingFeedback.findUnique({ where: { sessionId_userId: { sessionId, userId: actor.userId } } }),
    db.trainingFeedback.aggregate({ where: { sessionId }, _avg: { rating: true }, _count: true }),
    db.attendanceRecord.findUnique({ where: { sessionId_userId: { sessionId, userId: actor.userId } }, select: { status: true } }),
  ]);

  const teach = canTeach(actor, eventId, session);
  const isParticipant = hasEventPermission(actor, eventId, "training.attend");
  const started = session.startsAt <= new Date();
  return {
    session: full,
    canTeach: teach,
    canManage: hasEventPermission(actor, eventId, "training.manage"),
    isParticipant,
    myFeedback,
    // Değerlendirme yorumları yalnızca görevli ve organizatöre, isimsiz gösterilir.
    feedback: teach
      ? {
          average: feedbackStats._avg.rating,
          count: feedbackStats._count,
          comments: (
            await db.trainingFeedback.findMany({ where: { sessionId, comment: { not: null } }, select: { rating: true, comment: true }, orderBy: { createdAt: "desc" } })
          ),
        }
      : null,
    canGiveFeedback:
      isParticipant && started && session.status !== "CANCELLED" && !myFeedback && (myAttendance?.status === "PRESENT" || myAttendance?.status === "LATE"),
    myAttendance: myAttendance?.status ?? null,
  };
}

export async function addMaterial(actor: Actor, eventId: string, sessionId: string, input: unknown, file: File | null) {
  const data = parseInput(materialSchema, input);
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.forbidden("Yalnızca bu eğitimin görevlileri materyal ekleyebilir.");
  assertWritable(session.event);

  const validated =
    data.kind === "FILE"
      ? await (async () => {
          if (!file || file.size === 0) throw errors.validation("Dosya seçin.", { file: ["Dosya seçin."] });
          const maxMb = parseEventSettings(session.event.settings).uploads.materialMaxMb;
          return validateUpload(file, { maxBytes: maxMb * 1024 * 1024, allowed: ["pdf", "png", "jpeg", "webp", "zip"], field: "file" });
        })()
      : null;

  let discard: (() => Promise<void>) | null = null;
  try {
    return await db.$transaction(async (tx) => {
      let fileId: string | null = null;
      if (validated) {
        const stored = await storeFile(tx, validated, { ownerId: actor.userId, purpose: "TRAINING_MATERIAL", visibility: "PRIVATE" });
        discard = stored.discard;
        fileId = stored.record.id;
      }
      const material = await tx.trainingMaterial.create({
        data: {
          sessionId,
          authorId: actor.userId,
          kind: data.kind,
          title: data.title,
          body: data.kind === "NOTE" ? data.body : null,
          url: data.kind === "LINK" ? data.url : null,
          fileId,
        },
      });
      await writeAudit(tx, {
        actorId: actor.userId,
        eventId,
        action: "training.materialAdded",
        entityType: "TrainingMaterial",
        entityId: material.id,
        metadata: { kind: data.kind, sessionId },
      });
      return material;
    });
  } catch (error) {
    const d = discard as (() => Promise<void>) | null;
    if (d) await d().catch(() => undefined);
    throw error;
  }
}

export async function deleteMaterial(actor: Actor, eventId: string, sessionId: string, materialId: string) {
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.forbidden();
  assertWritable(session.event);
  const material = await db.trainingMaterial.findFirst({ where: { id: materialId, sessionId }, include: { file: true } });
  if (!material) throw errors.notFound("Materyal bulunamadı.");
  // Görevliler yalnızca kendi eklediklerini siler; organizatör hepsini.
  if (material.authorId !== actor.userId && !hasEventPermission(actor, eventId, "training.manage")) throw errors.forbidden();

  await db.$transaction(async (tx) => {
    await tx.trainingMaterial.delete({ where: { id: material.id } });
    if (material.file) await tx.storedFile.update({ where: { id: material.file.id }, data: { deletedAt: new Date() } });
    await writeAudit(tx, { actorId: actor.userId, eventId, action: "training.materialDeleted", entityType: "TrainingMaterial", entityId: material.id });
  });
  if (material.file) await deleteObject(material.file.storageKey).catch(() => undefined);
}

export async function askQuestion(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  const { body } = parseInput(z.object({ body: z.string().trim().min(5, "Soru en az 5 karakter olmalı.").max(2000) }), input);
  const session = await loadSession(db, eventId, sessionId);
  if (!hasEventPermission(actor, eventId, "training.attend")) throw errors.forbidden("Yalnızca katılımcılar soru sorabilir.");
  assertWritable(session.event);
  return db.trainingQuestion.create({ data: { sessionId, authorId: actor.userId, body } });
}

export async function answerQuestion(actor: Actor, eventId: string, sessionId: string, questionId: string, input: unknown) {
  const { answer } = parseInput(z.object({ answer: z.string().trim().min(2, "Cevap boş olamaz.").max(4000) }), input);
  const session = await loadSession(db, eventId, sessionId);
  if (!canTeach(actor, eventId, session)) throw errors.forbidden("Yalnızca bu eğitimin görevlileri cevaplayabilir.");
  assertWritable(session.event);
  const { count } = await db.trainingQuestion.updateMany({
    where: { id: questionId, sessionId },
    data: { answer, answeredById: actor.userId, answeredAt: new Date() },
  });
  if (count !== 1) throw errors.notFound("Soru bulunamadı.");
}

/** Eğitim değerlendirmesi: yalnızca katıldığı (geldi/geç) oturum için, bir kez. */
export async function submitFeedback(actor: Actor, eventId: string, sessionId: string, input: unknown) {
  const data = parseInput(
    z.object({
      rating: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
      comment: z.string().trim().max(2000).optional().transform((v) => v || null),
    }),
    input,
  );
  const session = await loadSession(db, eventId, sessionId);
  if (!hasEventPermission(actor, eventId, "training.attend")) throw errors.forbidden();
  assertWritable(session.event);
  const attendance = await db.attendanceRecord.findUnique({ where: { sessionId_userId: { sessionId, userId: actor.userId } } });
  if (!attendance || !["PRESENT", "LATE"].includes(attendance.status)) {
    throw errors.conflict("Yalnızca katıldığınız eğitimleri değerlendirebilirsiniz.");
  }
  try {
    await db.trainingFeedback.create({ data: { sessionId, userId: actor.userId, ...data } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw errors.conflict("Bu eğitimi zaten değerlendirdiniz.");
    }
    throw error;
  }
}

/**
 * Materyal dosyası indirme: dosyanın bağlı olduğu oturuma erişimi olan kişi (organizatör, görevli, katılımcı).
 * Yetkisizse 404 (dosyanın varlığı açığa çıkmaz).
 */
export async function getMaterialFileForDownload(actor: Actor, fileId: string) {
  const file = await db.storedFile.findFirst({
    where: { id: fileId, purpose: "TRAINING_MATERIAL", deletedAt: null },
    include: { materialOf: { select: { session: { select: { eventId: true, staff: { select: { userId: true } } } } } } },
  });
  const session = file?.materialOf?.session;
  if (!file || !session || !canViewTraining(actor, session.eventId, session)) throw errors.notFound("Dosya bulunamadı.");
  return file;
}
