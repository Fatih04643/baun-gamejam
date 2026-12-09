"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction, type ActionResult } from "@/server/action";
import { getActor, requireSession } from "@/server/auth/guards";
import { changeEventStatus, copyEvent, createEvent } from "@/server/modules/events/events.service";
import { respondToInvitation } from "@/server/modules/applications/acceptance.service";

async function currentActor() {
  const session = await requireSession();
  return getActor(session.user);
}

export async function createEventAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await currentActor();
    await createEvent(actor, {
      name: formData.get("name"),
      year: formData.get("year"),
      description: formData.get("description"),
      location: formData.get("location") || undefined,
      contactEmail: formData.get("contactEmail") || undefined,
      quotas: {
        PROGRAMMER: { seats: Number(formData.get("programmerSeats")), waitlistSize: Number(formData.get("programmerWaitlist")) },
        DESIGNER: { seats: Number(formData.get("designerSeats")), waitlistSize: Number(formData.get("designerWaitlist")) },
      },
    });
    revalidatePath("/panel");
    redirect("/panel");
  });
}

export async function copyEventAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await currentActor();
    await copyEvent(actor, {
      sourceEventId: formData.get("sourceEventId"),
      name: formData.get("name"),
      year: formData.get("year"),
    });
    revalidatePath("/panel");
    redirect("/panel");
  });
}

/** Form gövdesindeki eventId istemciden gelir; yetki servis katmanında yeniden kontrol edilir. */
export async function changeEventStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await currentActor();
    await changeEventStatus(actor, String(formData.get("eventId") ?? ""), { status: formData.get("status") });
    revalidatePath("/panel");
    revalidatePath("/");
  });
}

/** Katılımcının davete yanıtı: sahiplik kontrolü serviste (davet yalnızca kendi başvurusuna ait olmalı). */
export async function respondInvitationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireSession();
    await respondToInvitation(session.user.id, {
      invitationId: formData.get("invitationId"),
      accept: formData.get("accept") === "1",
    });
    revalidatePath("/panel");
  });
}
