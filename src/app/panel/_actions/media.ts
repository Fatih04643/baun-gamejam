"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import {
  addComment,
  addVideo,
  deleteComment,
  deleteMediaItem,
  moderateComment,
  moderateItem,
  reportContent,
  saveAlbum,
  toggleLike,
  uploadPhoto,
} from "@/server/modules/media/media.service";
import { saveSettingsSection } from "@/server/modules/events/settings.service";
import { actor, bool, file, refreshEvent, str } from "./_util";

type R<T = void> = Promise<ActionResult<T>>;

function refresh(eventId: string) {
  revalidatePath(`/panel/medya/${eventId}`, "layout");
  refreshEvent(eventId);
}

const shareInput = (fd: FormData) => ({
  caption: str(fd, "caption"),
  visibility: str(fd, "visibility") || "EVENT",
  albumId: str(fd, "albumId"),
  tagUserIds: fd.getAll("tagUserIds").filter((v) => typeof v === "string" && v),
  tagTeamIds: fd.getAll("tagTeamIds").filter((v) => typeof v === "string" && v),
});

export async function uploadMediaAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const a = await actor();
    const result = str(fd, "videoUrl")
      ? await addVideo(a, eventId, { ...shareInput(fd), videoUrl: str(fd, "videoUrl") })
      : await uploadPhoto(a, eventId, shareInput(fd), file(fd, "file"));
    refresh(eventId);
    return result;
  });
}

export async function deleteMediaAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteMediaItem(await actor(), eventId, str(fd, "itemId"));
    refresh(eventId);
  });
}

export async function likeAction(_p: ActionResult<{ liked: boolean }> | null, fd: FormData): R<{ liked: boolean }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await toggleLike(await actor(), eventId, str(fd, "itemId"));
    refresh(eventId);
    return result;
  });
}

export async function commentAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await addComment(await actor(), eventId, str(fd, "itemId"), { body: str(fd, "body") });
    refresh(eventId);
    return result;
  });
}

export async function deleteCommentAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await deleteComment(await actor(), eventId, str(fd, "commentId"));
    refresh(eventId);
  });
}

export async function reportAction(_p: ActionResult<{ autoHidden: boolean }> | null, fd: FormData): R<{ autoHidden: boolean }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await reportContent(await actor(), eventId, str(fd, "itemId"), { reason: str(fd, "reason"), commentId: str(fd, "commentId") });
    refresh(eventId);
    return result;
  });
}

export async function moderateAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const input = { status: str(fd, "status"), note: str(fd, "note") };
    if (str(fd, "commentId")) await moderateComment(await actor(), eventId, str(fd, "commentId"), input);
    else await moderateItem(await actor(), eventId, str(fd, "itemId"), input);
    refresh(eventId);
  });
}

export async function saveAlbumAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await saveAlbum(await actor(), eventId, str(fd, "albumId") || null, {
      title: str(fd, "title"),
      description: str(fd, "description"),
      visibility: str(fd, "visibility") || "EVENT",
    });
    refresh(eventId);
    return result;
  });
}

export async function saveMediaSettingsAction(_p: ActionResult | null, fd: FormData): R {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    await saveSettingsSection(await actor(), eventId, "media", {
      photoMaxMb: Number(str(fd, "photoMaxMb")),
      autoHideReports: Number(str(fd, "autoHideReports")),
      participantsCanPostPublic: bool(fd, "participantsCanPostPublic"),
    });
    refresh(eventId);
  });
}
