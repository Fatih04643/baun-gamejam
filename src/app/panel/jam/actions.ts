"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { runAction, type ActionResult } from "@/server/action";
import { getActor, requireSession } from "@/server/auth/guards";
import { getClientIp } from "@/server/http";
import { fromIstanbulLocal } from "@/lib/format";
import { saveCreativeInputs } from "@/server/modules/jam/creative.service";
import { applyFormation, assignToTeam, discardFormation, previewFormation, removeFromTeam } from "@/server/modules/jam/teams.service";
import {
  addDevlog,
  createSupportRequest,
  createTask,
  deleteTask,
  replySupportRequest,
  setMemberRoleTitle,
  setSupportStatus,
  updateTask,
  updateTeamProfile,
} from "@/server/modules/jam/workspace.service";
import { extendDeadline, saveJam } from "@/server/modules/jam/jam.service";
import { createGameVersion, deleteScreenshot, finalizeVersion, saveGameInfo, setGamePublished, uploadGameImage } from "@/server/modules/jam/games.service";
import { publishResults, reopenEvaluation, saveAwardCategories, saveEvaluation, saveJuryCriteria } from "@/server/modules/jam/jury.service";
import { requestVote } from "@/server/modules/jam/voting.service";
import { assignMember, removeMember } from "@/server/modules/events/events.service";

/**
 * Game Jam işlemleri. Formdan gelen kimlikler (eventId, teamId, gameId …) güvenilmez kabul edilir:
 * her servis yetkiyi ve kaydın o etkinliğe ait olduğunu sunucuda yeniden doğrular. Jüri kimliği, takım üyeliği
 * gibi bilgiler formdan DEĞİL oturumdan alınır.
 */

type R<T = void> = Promise<ActionResult<T>>;

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const file = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return v instanceof File ? v : null;
};

async function actor() {
  return getActor((await requireSession()).user);
}

function refresh(eventId: string) {
  revalidatePath(`/panel/jam/${eventId}`, "layout");
  revalidatePath(`/panel/etkinlik/${eventId}`, "layout");
}

// ───────────── Katılımcı: yaratıcı girdiler, takım alanı ─────────────

export async function saveCreativeAction(_p: ActionResult<{ missing: number }> | null, fd: FormData): R<{ missing: number }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await saveCreativeInputs(await actor(), eventId, {
      concepts: fd.getAll("concept"),
      colors: fd.getAll("color"),
      sentences: fd.getAll("sentence"),
    });
    refresh(eventId);
    return result;
  });
}

export async function updateTeamProfileAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await updateTeamProfile(await actor(), eventId, str(fd, "teamId"), { name: fd.get("name"), profile: fd.get("profile"), repoUrl: fd.get("repoUrl") }, file(fd, "logo"));
    refresh(eventId);
  });
}

export async function setRoleTitleAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await setMemberRoleTitle(await actor(), eventId, str(fd, "teamId"), { memberId: fd.get("memberId"), roleTitle: fd.get("roleTitle") });
    refresh(eventId);
  });
}

export async function createTaskAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await createTask(await actor(), eventId, str(fd, "teamId"), { title: fd.get("title"), description: fd.get("description"), assigneeId: fd.get("assigneeId") ?? "" });
    refresh(eventId);
  });
}

export async function updateTaskAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await updateTask(await actor(), eventId, str(fd, "teamId"), { taskId: fd.get("taskId"), status: fd.get("status"), assigneeId: fd.get("assigneeId") ?? "" });
    refresh(eventId);
  });
}

export async function deleteTaskAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteTask(await actor(), eventId, str(fd, "teamId"), str(fd, "taskId"));
    refresh(eventId);
  });
}

export async function addDevlogAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await addDevlog(await actor(), eventId, str(fd, "teamId"), { title: fd.get("title"), body: fd.get("body") });
    refresh(eventId);
  });
}

export async function createSupportAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await createSupportRequest(await actor(), eventId, { title: fd.get("title"), body: fd.get("body") });
    refresh(eventId);
  });
}

export async function replySupportAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await replySupportRequest(await actor(), eventId, str(fd, "requestId"), { body: fd.get("body") });
    refresh(eventId);
  });
}

export async function setSupportStatusAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await setSupportStatus(await actor(), eventId, str(fd, "requestId"), { status: fd.get("status") });
    refresh(eventId);
  });
}

// ───────────── Oyun teslimi ─────────────

export async function saveGameInfoAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const credits = fd.getAll("creditUser").map((userId, i) => ({ userId: String(userId), role: String(fd.getAll("creditRole")[i] ?? "") }));
    await saveGameInfo(await actor(), eventId, {
      title: fd.get("title"),
      description: fd.get("description"),
      genre: fd.get("genre"),
      engine: fd.get("engine"),
      technologies: fd.get("technologies"),
      instructions: fd.get("instructions"),
      videoUrl: fd.get("videoUrl"),
      credits,
    });
    refresh(eventId);
  });
}

export async function uploadGameImageAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await uploadGameImage(await actor(), eventId, str(fd, "kind") === "cover" ? "cover" : "screenshot", file(fd, "image"));
    refresh(eventId);
  });
}

export async function deleteScreenshotAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteScreenshot(await actor(), eventId, str(fd, "screenshotId"));
    refresh(eventId);
  });
}

export async function createVersionAction(_p: ActionResult<{ rejected: number }> | null, fd: FormData): R<{ rejected: number }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const { rejected } = await createGameVersion(
      await actor(),
      eventId,
      { notes: fd.get("notes"), sourceUrl: fd.get("sourceUrl"), downloadUrl: fd.get("downloadUrl") },
      file(fd, "build"),
    );
    refresh(eventId);
    return { rejected: rejected.length };
  });
}

export async function finalizeVersionAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await finalizeVersion(await actor(), eventId, str(fd, "versionId"));
    refresh(eventId);
  });
}

// ───────────── Jüri ─────────────

export async function saveEvaluationAction(_p: ActionResult<{ submitted: boolean }> | null, fd: FormData): R<{ submitted: boolean }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const scores: Record<string, string> = {};
    for (const [key, value] of fd.entries()) {
      if (key.startsWith("score:") && typeof value === "string") scores[key.slice(6)] = value.trim();
    }
    const result = await saveEvaluation(await actor(), eventId, str(fd, "gameId"), {
      scores,
      feedback: fd.get("feedback"),
      submit: str(fd, "intent") === "submit",
    });
    refresh(eventId);
    return result;
  });
}

// ───────────── Organizatör ─────────────

export async function previewFormationAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await previewFormation(await actor(), eventId, {
      teamCount: fd.get("teamCount"),
      programmersPerTeam: fd.get("programmersPerTeam"),
      designersPerTeam: fd.get("designersPerTeam"),
      distributeExtras: fd.get("distributeExtras") === "on",
    });
    refresh(eventId);
  });
}

export async function applyFormationAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await applyFormation(await actor(), eventId, str(fd, "formationId"));
    refresh(eventId);
  });
}

export async function discardFormationAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await discardFormation(await actor(), eventId, str(fd, "formationId"));
    refresh(eventId);
  });
}

export async function assignToTeamAction(_p: ActionResult<{ warnings: string[] }> | null, fd: FormData): R<{ warnings: string[] }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await assignToTeam(await actor(), eventId, { userId: fd.get("userId"), teamId: fd.get("teamId"), reason: fd.get("reason") });
    refresh(eventId);
    return result;
  });
}

export async function removeFromTeamAction(_p: ActionResult<{ warnings: string[] }> | null, fd: FormData): R<{ warnings: string[] }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await removeFromTeam(await actor(), eventId, { userId: fd.get("userId"), reason: fd.get("reason"), leaveEvent: fd.get("leaveEvent") === "on" });
    refresh(eventId);
    return result;
  });
}

export async function saveJamAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await saveJam(await actor(), eventId, {
      rules: fd.get("rules"),
      themeTitle: fd.get("themeTitle"),
      themeDescription: fd.get("themeDescription"),
      themeRevealAt: fromIstanbulLocal(fd.get("themeRevealAt")),
      startsAt: fromIstanbulLocal(fd.get("startsAt")),
      endsAt: fromIstanbulLocal(fd.get("endsAt")),
      votingStartsAt: fromIstanbulLocal(fd.get("votingStartsAt")),
      votingEndsAt: fromIstanbulLocal(fd.get("votingEndsAt")),
      resultsPublishAt: fromIstanbulLocal(fd.get("resultsPublishAt")),
    });
    refresh(eventId);
  });
}

export async function extendDeadlineAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await extendDeadline(await actor(), eventId, { endsAt: fromIstanbulLocal(fd.get("endsAt")), reason: fd.get("reason") });
    refresh(eventId);
  });
}

export async function setGamePublishedAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await setGamePublished(await actor(), eventId, str(fd, "gameId"), str(fd, "publish") === "1");
    refresh(eventId);
    revalidatePath("/oyun", "layout");
  });
}

export async function saveCriteriaAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const keys = fd.getAll("key");
    const criteria = keys
      .map((key, i) => ({
        key: String(key),
        name: String(fd.getAll("name")[i] ?? ""),
        description: String(fd.getAll("description")[i] ?? ""),
        minScore: fd.getAll("minScore")[i],
        maxScore: fd.getAll("maxScore")[i],
        weight: fd.getAll("weight")[i],
      }))
      .filter((c) => c.key.trim() || c.name.trim());
    await saveJuryCriteria(await actor(), eventId, { criteria });
    refresh(eventId);
  });
}

export async function saveCategoriesAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const names = fd.getAll("catName");
    const categories = names
      .map((name, i) => ({
        name: String(name),
        kind: String(fd.getAll("catKind")[i] ?? ""),
        criterionKey: String(fd.getAll("catCriterion")[i] ?? ""),
        winners: fd.getAll("catWinners")[i],
      }))
      .filter((c) => c.name.trim());
    await saveAwardCategories(await actor(), eventId, { categories });
    refresh(eventId);
  });
}

export async function reopenEvaluationAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await reopenEvaluation(await actor(), eventId, str(fd, "evaluationId"), { reason: fd.get("reason") });
    refresh(eventId);
  });
}

export async function publishResultsAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await publishResults(await actor(), eventId);
    refresh(eventId);
    revalidatePath("/etkinlik", "layout");
  });
}

export async function assignMemberAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await assignMember(await actor(), eventId, { email: fd.get("email"), role: fd.get("role") });
    refresh(eventId);
  });
}

export async function removeMemberAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await removeMember(await actor(), eventId, str(fd, "memberId"));
    refresh(eventId);
  });
}

// ───────────── Herkese açık oylama ─────────────

export async function requestVoteAction(_p: ActionResult<{ sent: boolean }> | null, fd: FormData): R<{ sent: boolean }> {
  return runAction(async () => requestVote({ gameId: fd.get("gameId"), email: fd.get("email") }, getClientIp(await headers())));
}
