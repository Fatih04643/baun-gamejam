"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { deleteAnnouncement, markNotificationsRead, saveAnnouncement } from "@/server/modules/notifications/notifications.service";
import { resetEmailTemplate, saveEmailTemplate } from "@/server/modules/notifications/email-templates.service";
import { saveSettingsSection } from "@/server/modules/events/settings.service";
import { actor, bool, localDate, refreshEvent, str } from "./_util";

type R<T = void> = Promise<ActionResult<T>>;

export async function markReadAction(_p: ActionResult<{ updated: number }> | null, fd: FormData): R<{ updated: number }> {
  return runAction(async () => {
    const result = await markNotificationsRead(await actor(), str(fd, "target") || "all");
    revalidatePath("/", "layout");
    return result;
  });
}

export async function saveAnnouncementAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await saveAnnouncement(await actor(), eventId, str(fd, "announcementId") || null, {
      title: str(fd, "title"),
      body: str(fd, "body"),
      audience: fd.getAll("audience").filter((v): v is string => typeof v === "string"),
      isPublic: bool(fd, "isPublic"),
      sendEmail: bool(fd, "sendEmail"),
      publishAt: localDate(fd, "publishAt"),
    });
    refreshEvent(eventId);
    revalidatePath("/panel/duyurular");
    return result;
  });
}

export async function deleteAnnouncementAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteAnnouncement(await actor(), eventId, str(fd, "announcementId"));
    refreshEvent(eventId);
  });
}

export async function saveRemindersAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const num = (k: string) => Number(str(fd, k) || 0);
    await saveSettingsSection(await actor(), eventId, "reminders", {
      applicationHours: num("applicationHours"),
      invitationHours: num("invitationHours"),
      trainingHours: num("trainingHours"),
      submissionHours: num("submissionHours"),
      juryEveryHours: num("juryEveryHours"),
    });
    refreshEvent(eventId);
  });
}

export async function saveEmailTemplateAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    await saveEmailTemplate(await actor(), str(fd, "key"), { subject: str(fd, "subject"), body: str(fd, "body"), isActive: bool(fd, "isActive") });
    revalidatePath("/panel/yonetim/eposta-sablonlari");
  });
}

export async function resetEmailTemplateAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    await resetEmailTemplate(await actor(), str(fd, "key"));
    revalidatePath("/panel/yonetim/eposta-sablonlari");
  });
}
