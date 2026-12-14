"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { issueEligible, revokeCertificate, saveTemplate } from "@/server/modules/certificates/certificates.service";
import { saveSettingsSection } from "@/server/modules/events/settings.service";
import { actor, bool, refreshEvent, str } from "./_util";

type R<T = void> = Promise<ActionResult<T>>;

export async function saveCertificateTemplateAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await saveTemplate(await actor(), eventId, str(fd, "kind"), {
      title: str(fd, "title"),
      body: str(fd, "body"),
      signatoryName: str(fd, "signatoryName"),
      signatoryTitle: str(fd, "signatoryTitle"),
      accentColor: str(fd, "accentColor"),
    });
    refreshEvent(eventId);
  });
}

export async function issueCertificatesAction(_p: ActionResult<{ issued: number }> | null, fd: FormData): R<{ issued: number }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await issueEligible(await actor(), eventId, { kinds: fd.getAll("kinds").filter((v) => typeof v === "string") });
    refreshEvent(eventId);
    revalidatePath("/panel/belgeler");
    return result;
  });
}

export async function revokeCertificateAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await revokeCertificate(await actor(), eventId, str(fd, "certificateId"), { reason: str(fd, "reason") });
    refreshEvent(eventId);
    revalidatePath("/panel/belgeler");
  });
}

export async function saveCertificateSettingsAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await saveSettingsSection(await actor(), eventId, "certificates", {
      requireAttendance: bool(fd, "requireAttendance"),
      requireSubmission: bool(fd, "requireSubmission"),
      juryMinEvaluations: Number(str(fd, "juryMinEvaluations") || 0),
    });
    refreshEvent(eventId);
  });
}
