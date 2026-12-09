"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { getActor, requireSession } from "@/server/auth/guards";
import {
  addNote,
  applySelection,
  recomputeScores,
  scoreApplication,
  setManualDecision,
  updateCriteria,
} from "@/server/modules/applications/evaluation.service";
import { inviteFromWaitlist, publishDecisions } from "@/server/modules/applications/acceptance.service";
import { retryEmail } from "@/server/modules/notifications/email-monitor.service";

/**
 * Organizatör işlemleri. eventId/applicationId formdan (istemciden) gelir; bu yüzden her servis
 * yetkiyi ve kaydın o etkinliğe ait olduğunu SUNUCUDA yeniden doğrular.
 */

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

async function actor() {
  const session = await requireSession();
  return getActor(session.user);
}

function refresh(eventId: string) {
  revalidatePath(`/panel/etkinlik/${eventId}`, "layout");
}

export async function scoreAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const scores: Record<string, string> = {};
    for (const [key, value] of fd.entries()) {
      if (key.startsWith("score.") && typeof value === "string" && value !== "") scores[key.slice(6)] = value;
    }
    await scoreApplication(await actor(), eventId, str(fd, "applicationId"), { scores });
    refresh(eventId);
  });
}

export async function noteAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await addNote(await actor(), eventId, str(fd, "applicationId"), { body: fd.get("body") });
    refresh(eventId);
  });
}

export async function manualDecisionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await setManualDecision(await actor(), eventId, str(fd, "applicationId"), {
      status: fd.get("status"),
      reason: fd.get("reason"),
    });
    refresh(eventId);
  });
}

export async function recomputeAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await recomputeScores(await actor(), eventId);
    refresh(eventId);
  });
}

export async function applySelectionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await applySelection(await actor(), eventId);
    refresh(eventId);
  });
}

export async function publishDecisionsAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await publishDecisions(await actor(), eventId);
    refresh(eventId);
  });
}

export async function inviteFromWaitlistAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await inviteFromWaitlist(await actor(), eventId, str(fd, "applicationId"));
    refresh(eventId);
  });
}

export async function retryEmailAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await retryEmail(await actor(), eventId, str(fd, "emailId"));
    refresh(eventId);
  });
}

export async function updateCriteriaAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const keys = fd.getAll("key").map(String);
    const criteria = keys.map((key, i) => ({
      key,
      name: fd.getAll("name")[i],
      weight: fd.getAll("weight")[i],
      minScore: fd.getAll("minScore")[i],
      maxScore: fd.getAll("maxScore")[i],
    }));
    await updateCriteria(await actor(), eventId, { criteria });
    refresh(eventId);
  });
}
