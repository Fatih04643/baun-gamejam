import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";
import { enqueueEmail } from "@/server/email/outbox";
import { emailTemplates } from "@/server/email/templates";
import { assertCanViewTeam, assertWritable, loadEvent, parseId, requireMyTeam } from "./jam.access";
import { normalizeGithubRepoUrl } from "./jam.rules";
import { getTeamCreativeInputs } from "./creative.service";

/**
 * Takım özel çalışma alanı (madde 10–11): profil, logo, üyeler ve görevleri, görev panosu, Devlog,
 * GitHub deposu ve eğitmen destek talepleri. Yalnızca takımın aktif üyeleri, organizatör ve destek veren
 * eğitmenler erişir; diğer takımlar birbirinin alanını göremez.
 */

export async function getTeamWorkspace(actor: Actor, eventId: string, teamId?: string) {
  const resolvedTeamId = teamId ?? (await requireMyTeam(db, actor, eventId)).teamId;
  const access = await assertCanViewTeam(db, actor, eventId, resolvedTeamId);
  const team = await db.team.findUniqueOrThrow({
    where: { id: access.teamId },
    select: {
      id: true,
      number: true,
      name: true,
      profile: true,
      repoUrl: true,
      logoFileId: true,
      members: {
        where: { isActive: true },
        orderBy: { joinedAt: "asc" },
        select: { id: true, userId: true, category: true, roleTitle: true, user: { select: { fullName: true, email: true } } },
      },
      tasks: { orderBy: [{ status: "asc" }, { createdAt: "asc" }], select: { id: true, title: true, description: true, status: true, assigneeId: true, assignee: { select: { fullName: true } } } },
      devlogs: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, title: true, body: true, createdAt: true, author: { select: { fullName: true } } } },
      supportRequests: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          body: true,
          status: true,
          createdAt: true,
          createdBy: { select: { fullName: true } },
          assignedTo: { select: { fullName: true } },
          messages: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, createdAt: true, author: { select: { fullName: true } } } },
        },
      },
      game: { select: { id: true, title: true, finalVersionId: true, publishedAt: true, _count: { select: { versions: true } } } },
    },
  });
  // Yaratıcı girdiler yalnızca takım üyelerine ve organizatöre (destek veren eğitmen görmez).
  const canSeeInputs = access.isMember || hasEventPermission(actor, eventId, "team.manage");
  return {
    team,
    isMember: access.isMember,
    creativeInputs: canSeeInputs ? await getTeamCreativeInputs(actor, eventId, team.id) : null,
  };
}

/** Yazma işlemleri yalnızca takımın aktif üyesi (veya organizatör) tarafından yapılır. */
async function assertCanEditTeam(actor: Actor, eventId: string, teamId: string) {
  const access = await assertCanViewTeam(db, actor, eventId, teamId);
  if (!access.isMember && !hasEventPermission(actor, eventId, "team.manage")) throw errors.forbidden("Yalnızca takım üyeleri düzenleyebilir.");
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  return { ...access, event };
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "Takım adı en az 2 karakter.").max(80),
  profile: z.string().trim().max(2000).default(""),
  repoUrl: z.string().trim().max(300).default(""),
});

export async function updateTeamProfile(actor: Actor, eventId: string, teamId: string, input: unknown, logo: File | null) {
  const { event } = await assertCanEditTeam(actor, eventId, teamId);
  const data = parseInput(profileSchema, input);
  const repoUrl = data.repoUrl ? normalizeGithubRepoUrl(data.repoUrl) : null;
  if (data.repoUrl && !repoUrl) throw errors.validation("GitHub depo bağlantısı https://github.com/sahip/depo biçiminde olmalı.", { repoUrl: ["Geçersiz bağlantı."] });
  const validated =
    logo && logo.size > 0
      ? await validateUpload(logo, { maxBytes: event.config.uploads.imageMaxMb * 1024 * 1024, allowed: ["png", "jpeg", "webp"], field: "logo" })
      : null;

  let discard: (() => Promise<void>) | null = null;
  let oldKey: string | null = null;
  try {
    await db.$transaction(async (tx) => {
      const current = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { logo: { select: { id: true, storageKey: true } } } });
      let logoFileId: string | undefined;
      if (validated) {
        const stored = await storeFile(tx, validated, { ownerId: actor.userId, purpose: "TEAM_LOGO", visibility: "PRIVATE" });
        discard = stored.discard;
        logoFileId = stored.record.id;
        if (current.logo) {
          oldKey = current.logo.storageKey;
          await tx.storedFile.update({ where: { id: current.logo.id }, data: { deletedAt: new Date() } });
        }
      }
      await tx.team.update({ where: { id: teamId }, data: { name: data.name, profile: data.profile, repoUrl, ...(logoFileId ? { logoFileId } : {}) } });
      await writeAudit(tx, { actorId: actor.userId, eventId, action: "team.profileUpdated", entityType: "Team", entityId: teamId, metadata: { name: data.name, repoUrl } });
    });
  } catch (error) {
    const d = discard as (() => Promise<void>) | null;
    if (d) await d().catch(() => undefined);
    throw error;
  }
  if (oldKey) await deleteObject(oldKey).catch(() => undefined);
}

export async function setMemberRoleTitle(actor: Actor, eventId: string, teamId: string, input: unknown) {
  await assertCanEditTeam(actor, eventId, teamId);
  const { memberId, roleTitle } = parseInput(z.object({ memberId: z.uuid(), roleTitle: z.string().trim().max(100) }), input);
  const { count } = await db.teamMember.updateMany({ where: { id: memberId, teamId, isActive: true }, data: { roleTitle: roleTitle || null } });
  if (count !== 1) throw errors.notFound("Üye bulunamadı.");
}

// ───────────────────────────── Görevler ve Devlog ─────────────────────────────

async function assertAssignee(teamId: string, assigneeId: string | undefined) {
  if (!assigneeId) return null;
  const member = await db.teamMember.findFirst({ where: { teamId, userId: assigneeId, isActive: true } });
  if (!member) throw errors.validation("Görev yalnızca takım üyesine atanabilir.");
  return assigneeId;
}

export async function createTask(actor: Actor, eventId: string, teamId: string, input: unknown) {
  await assertCanEditTeam(actor, eventId, teamId);
  const data = parseInput(
    z.object({
      title: z.string().trim().min(2, "Görev başlığı gerekli.").max(150),
      description: z.string().trim().max(2000).default(""),
      assigneeId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
    }),
    input,
  );
  return db.teamTask.create({
    data: { teamId, title: data.title, description: data.description, assigneeId: await assertAssignee(teamId, data.assigneeId), createdById: actor.userId },
  });
}

export async function updateTask(actor: Actor, eventId: string, teamId: string, input: unknown) {
  await assertCanEditTeam(actor, eventId, teamId);
  const data = parseInput(
    z.object({
      taskId: z.uuid(),
      status: z.enum(["TODO", "IN_PROGRESS", "DONE"]),
      assigneeId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
    }),
    input,
  );
  const { count } = await db.teamTask.updateMany({
    where: { id: data.taskId, teamId },
    data: { status: data.status, assigneeId: await assertAssignee(teamId, data.assigneeId) },
  });
  if (count !== 1) throw errors.notFound("Görev bulunamadı.");
}

export async function deleteTask(actor: Actor, eventId: string, teamId: string, taskId: string) {
  await assertCanEditTeam(actor, eventId, teamId);
  const { count } = await db.teamTask.deleteMany({ where: { id: parseId(taskId), teamId } });
  if (count !== 1) throw errors.notFound("Görev bulunamadı.");
}

export async function addDevlog(actor: Actor, eventId: string, teamId: string, input: unknown) {
  await assertCanEditTeam(actor, eventId, teamId);
  const data = parseInput(
    z.object({ title: z.string().trim().min(2, "Başlık gerekli.").max(150), body: z.string().trim().min(5, "Devlog en az 5 karakter.").max(10_000) }),
    input,
  );
  return db.devlogEntry.create({ data: { teamId, authorId: actor.userId, ...data } });
}

// ───────────────────────────── Destek talepleri ─────────────────────────────

export async function createSupportRequest(actor: Actor, eventId: string, input: unknown) {
  const { teamId } = await requireMyTeam(db, actor, eventId);
  const event = await loadEvent(db, eventId);
  assertWritable(event);
  const data = parseInput(
    z.object({ title: z.string().trim().min(3, "Başlık en az 3 karakter.").max(150), body: z.string().trim().min(10, "Açıklama en az 10 karakter.").max(4000) }),
    input,
  );
  return db.$transaction(async (tx) => {
    const request = await tx.supportRequest.create({ data: { eventId, teamId, createdById: actor.userId, ...data } });
    const staff = await tx.eventMember.findMany({
      where: { eventId, isActive: true, role: { in: ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
      select: { user: { select: { email: true, isActive: true } } },
      distinct: ["userId"],
    });
    const team = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { name: true } });
    for (const s of staff.filter((x) => x.user.isActive)) {
      await enqueueEmail(tx, {
        to: s.user.email,
        eventId,
        entityType: "SupportRequest",
        entityId: request.id,
        content: emailTemplates.supportRequested({ eventName: event.name, teamName: team.name, title: data.title, link: `${getEnv().APP_URL}/panel/jam/${eventId}/destek` }),
      });
    }
    return request;
  });
}

async function loadSupportRequest(actor: Actor, eventId: string, requestId: string) {
  const request = await db.supportRequest.findFirst({ where: { id: parseId(requestId, "Talep bulunamadı."), eventId } });
  if (!request) throw errors.notFound("Talep bulunamadı.");
  await assertCanViewTeam(db, actor, eventId, request.teamId);
  return request;
}

export async function replySupportRequest(actor: Actor, eventId: string, requestId: string, input: unknown) {
  const request = await loadSupportRequest(actor, eventId, requestId);
  const { body } = parseInput(z.object({ body: z.string().trim().min(2, "Mesaj boş olamaz.").max(4000) }), input);
  const isStaff = hasEventPermission(actor, eventId, "support.respond");
  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { requestId: request.id, authorId: actor.userId, body } });
    // Eğitmen yanıtladığında talep "ilgileniliyor" olur ve yanıtlayan kişiye atanır.
    if (isStaff && request.status === "OPEN") {
      await tx.supportRequest.update({ where: { id: request.id }, data: { status: "IN_PROGRESS", assignedToId: request.assignedToId ?? actor.userId } });
    }
  });
}

export async function setSupportStatus(actor: Actor, eventId: string, requestId: string, input: unknown) {
  assertEventPermission(actor, eventId, "support.respond");
  const request = await loadSupportRequest(actor, eventId, requestId);
  const { status } = parseInput(z.object({ status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]) }), input);
  await db.supportRequest.update({
    where: { id: request.id },
    data: { status, assignedToId: status === "OPEN" ? null : (request.assignedToId ?? actor.userId), resolvedAt: status === "RESOLVED" ? new Date() : null },
  });
}

/** Eğitmen/organizatör destek kuyruğu. */
export async function listSupportRequests(actor: Actor, eventId: string, rawStatus?: string) {
  assertEventPermission(actor, eventId, "support.respond");
  const status = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]).safeParse(rawStatus);
  return db.supportRequest.findMany({
    where: { eventId, ...(status.success ? { status: status.data } : {}) },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      title: true,
      body: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      team: { select: { id: true, name: true } },
      createdBy: { select: { fullName: true } },
      assignedTo: { select: { fullName: true } },
      messages: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, createdAt: true, author: { select: { fullName: true } } } },
    },
  });
}
