"use server";

import { runAction, type ActionResult } from "@/server/action";
import {
  allocateEquipment,
  assignTeamWorkspace,
  deleteBudgetEntry,
  deleteCatering,
  deleteOrganizerTask,
  deleteSponsor,
  returnEquipment,
  saveBudgetEntry,
  saveCatering,
  saveEquipment,
  saveOrganizerTask,
  saveSponsor,
  saveWorkspace,
} from "@/server/modules/organization/organization.service";
import { actor, bool, file, localDate, refreshEvent, str } from "./_util";

type R<T = void> = Promise<ActionResult<T>>;

/** Ortak sarmalayıcı: işlemi yapar ve etkinlik yönetim sayfalarını tazeler. */
function act<T>(fd: FormData, fn: (eventId: string, a: Awaited<ReturnType<typeof actor>>) => Promise<T>) {
  return runAction(async () => {
    const eventId = str(fd, "eventId");
    const result = await fn(eventId, await actor());
    refreshEvent(eventId);
    return result;
  });
}

export async function saveSponsorAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveSponsor(a, eventId, str(fd, "sponsorId") || null, {
      name: str(fd, "name"),
      category: str(fd, "category"),
      url: str(fd, "url"),
      supportType: str(fd, "supportType"),
      cashAmount: str(fd, "cashAmount") || 0,
      inKindDescription: str(fd, "inKindDescription"),
      inKindValue: str(fd, "inKindValue") || 0,
      isPublic: bool(fd, "isPublic"),
      order: str(fd, "order") || 0,
    }, file(fd, "logo")),
  );
}

export async function deleteSponsorAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => deleteSponsor(a, eventId, str(fd, "sponsorId")));
}

export async function saveBudgetEntryAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveBudgetEntry(a, eventId, str(fd, "entryId") || null, {
      kind: str(fd, "kind"),
      category: str(fd, "category"),
      description: str(fd, "description"),
      amount: str(fd, "amount"),
      occurredOn: str(fd, "occurredOn"),
      sponsorId: str(fd, "sponsorId"),
    }),
  );
}

export async function deleteBudgetEntryAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => deleteBudgetEntry(a, eventId, str(fd, "entryId")));
}

export async function saveEquipmentAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveEquipment(a, eventId, str(fd, "equipmentId") || null, { name: str(fd, "name"), kind: str(fd, "kind"), quantity: str(fd, "quantity"), notes: str(fd, "notes") }),
  );
}

export async function allocateEquipmentAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) => {
    const target = str(fd, "target"); // "team:<id>" veya "user:<id>"
    const [kind, targetId] = target.split(":");
    return allocateEquipment(a, eventId, {
      equipmentId: str(fd, "equipmentId"),
      teamId: kind === "team" ? targetId : "",
      userId: kind === "user" ? targetId : "",
      quantity: str(fd, "quantity"),
      note: str(fd, "note"),
    });
  });
}

export async function returnEquipmentAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => returnEquipment(a, eventId, str(fd, "allocationId")));
}

export async function saveWorkspaceAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveWorkspace(a, eventId, str(fd, "workspaceId") || null, { name: str(fd, "name"), capacity: str(fd, "capacity"), notes: str(fd, "notes") }),
  );
}

export async function assignWorkspaceAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => assignTeamWorkspace(a, eventId, str(fd, "teamId"), str(fd, "workspaceId") || null));
}

export async function saveCateringAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveCatering(a, eventId, str(fd, "planId") || null, {
      servedAt: localDate(fd, "servedAt") ?? "",
      meal: str(fd, "meal"),
      description: str(fd, "description"),
      headcount: str(fd, "headcount"),
      estimatedCost: str(fd, "estimatedCost") || 0,
      supplier: str(fd, "supplier"),
    }),
  );
}

export async function deleteCateringAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => deleteCatering(a, eventId, str(fd, "planId")));
}

export async function saveOrganizerTaskAction(_p: ActionResult<{ id: string }> | null, fd: FormData): R<{ id: string }> {
  return act(fd, (eventId, a) =>
    saveOrganizerTask(a, eventId, str(fd, "taskId") || null, {
      title: str(fd, "title"),
      description: str(fd, "description"),
      status: str(fd, "status") || "TODO",
      dueAt: localDate(fd, "dueAt") ?? "",
      assigneeId: str(fd, "assigneeId"),
    }),
  );
}

export async function deleteOrganizerTaskAction(_p: ActionResult | null, fd: FormData): R {
  return act(fd, (eventId, a) => deleteOrganizerTask(a, eventId, str(fd, "taskId")));
}
