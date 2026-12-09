"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { runAction, type ActionResult } from "@/server/action";
import { getActor, requireSession } from "@/server/auth/guards";
import { getClientIp } from "@/server/http";
import { fromIstanbulLocal } from "@/lib/format";
import {
  cancelTrainingSession,
  createTrainingSession,
  updateTrainingSession,
} from "@/server/modules/training/training.service";
import {
  addMaterial,
  answerQuestion,
  askQuestion,
  deleteMaterial,
  submitFeedback,
} from "@/server/modules/training/materials.service";
import {
  checkInWithQr,
  issueQrCode,
  markAttendance,
  sendAttendanceWarnings,
} from "@/server/modules/training/attendance.service";
import {
  approveMinutes,
  approvePayout,
  correctPayout,
  markPayoutPaid,
  reportActualMinutes,
  setFeeRate,
} from "@/server/modules/training/fees.service";

/**
 * Eğitim, yoklama ve hakediş işlemleri. Formdan gelen eventId/sessionId/kayıt kimlikleri güvenilmez kabul edilir:
 * her servis yetkiyi ve kaydın o etkinliğe ait olduğunu sunucuda yeniden doğrular.
 */

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

async function actor() {
  return getActor((await requireSession()).user);
}

function refresh(eventId: string) {
  revalidatePath(`/panel/egitim/${eventId}`, "layout");
  revalidatePath(`/panel/etkinlik/${eventId}`, "layout");
}

const sessionInput = (fd: FormData) => ({
  title: fd.get("title"),
  description: fd.get("description"),
  location: fd.get("location"),
  startsAt: fromIstanbulLocal(fd.get("startsAt")),
  endsAt: fromIstanbulLocal(fd.get("endsAt")),
  staff: fd.getAll("staff").map((v) => {
    const [userId, role] = String(v).split(":");
    return { userId, role };
  }),
});

// ───────────── Planlama (organizatör) ─────────────

export async function createSessionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await createTrainingSession(await actor(), eventId, sessionInput(fd));
    refresh(eventId);
  });
}

export async function updateSessionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await updateTrainingSession(await actor(), eventId, str(fd, "sessionId"), sessionInput(fd));
    refresh(eventId);
  });
}

export async function cancelSessionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await cancelTrainingSession(await actor(), eventId, str(fd, "sessionId"), { reason: fd.get("reason") });
    refresh(eventId);
  });
}

// ───────────── Materyal, soru, değerlendirme ─────────────

export async function addMaterialAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const file = fd.get("file");
    await addMaterial(
      await actor(),
      eventId,
      str(fd, "sessionId"),
      { kind: fd.get("kind"), title: fd.get("title"), body: fd.get("body"), url: fd.get("url") },
      file instanceof File ? file : null,
    );
    refresh(eventId);
  });
}

export async function deleteMaterialAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteMaterial(await actor(), eventId, str(fd, "sessionId"), str(fd, "materialId"));
    refresh(eventId);
  });
}

export async function askQuestionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await askQuestion(await actor(), eventId, str(fd, "sessionId"), { body: fd.get("body") });
    refresh(eventId);
  });
}

export async function answerQuestionAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await answerQuestion(await actor(), eventId, str(fd, "sessionId"), str(fd, "questionId"), { answer: fd.get("answer") });
    refresh(eventId);
  });
}

export async function feedbackAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await submitFeedback(await actor(), eventId, str(fd, "sessionId"), { rating: fd.get("rating"), comment: fd.get("comment") });
    refresh(eventId);
  });
}

// ───────────── Yoklama ─────────────

export async function markAttendanceAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await markAttendance(await actor(), eventId, str(fd, "sessionId"), {
      userId: fd.get("userId"),
      status: fd.get("status"),
      reason: str(fd, "reason") || undefined,
    });
    refresh(eventId);
  });
}

/** Ekranda gösterilecek yeni QR kodu (PNG data URL). Kodun ham değeri yalnızca bu yanıtla görevliye gider. */
export async function issueQrAction(eventId: string, sessionId: string): Promise<ActionResult<{ image: string; expiresAt: string; ttlSeconds: number }>> {
  return runAction(async () => {
    const qr = await issueQrCode(await actor(), eventId, sessionId);
    const image = await QRCode.toDataURL(qr.url, { width: 480, margin: 1, errorCorrectionLevel: "M" });
    return { image, expiresAt: qr.expiresAt.toISOString(), ttlSeconds: qr.ttlSeconds };
  });
}

export async function checkInAction(_p: ActionResult<{ sessionTitle: string; status: string }> | null, fd: FormData) {
  return runAction(async () => checkInWithQr(await actor(), str(fd, "k"), getClientIp(await headers())));
}

export async function sendWarningsAction(_p: ActionResult<{ sent: number }> | null, fd: FormData) {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await sendAttendanceWarnings(await actor(), eventId);
    refresh(eventId);
    return result;
  });
}

// ───────────── Hakediş ─────────────

export async function reportMinutesAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await reportActualMinutes(await actor(), eventId, str(fd, "sessionId"), { minutes: fd.get("minutes") });
    refresh(eventId);
  });
}

export async function setRateAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await setFeeRate(await actor(), eventId, {
      role: fd.get("role"),
      userId: str(fd, "userId"),
      sessionId: str(fd, "sessionId"),
      hourlyRate: str(fd, "hourlyRate").replace(",", "."),
    });
    refresh(eventId);
  });
}

export async function approveMinutesAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await approveMinutes(await actor(), eventId, str(fd, "sessionId"), { staffUserId: fd.get("staffUserId"), minutes: fd.get("minutes") });
    refresh(eventId);
  });
}

export async function approvePayoutAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await approvePayout(await actor(), eventId, str(fd, "payoutId"));
    refresh(eventId);
  });
}

export async function markPaidAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await markPayoutPaid(await actor(), eventId, str(fd, "payoutId"), { paidAt: fd.get("paidAt"), note: fd.get("note") });
    refresh(eventId);
  });
}

export async function correctPayoutAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await correctPayout(await actor(), eventId, str(fd, "payoutId"), { minutes: fd.get("minutes"), reason: fd.get("reason") });
    refresh(eventId);
  });
}
