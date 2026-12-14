import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db, type Db } from "@/server/db";
import { errors, parseInput } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { assertEventPermission } from "@/server/auth/assert";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { storeFile, validateUpload } from "@/server/files";
import { deleteObject } from "@/server/storage";
import { parseEventSettings } from "../events/event-settings";
import { processPhoto } from "./image";

/**
 * Medya ve sosyal paylaşım (madde 15).
 * Görünürlük kuralları (tek yerde, `visibilityWhere`):
 *  - Ziyaretçi / etkinlik dışı: yalnızca PUBLIC + VISIBLE ve etkinlik yayında veya arşivde.
 *  - Etkinlik üyesi: VISIBLE olan PUBLIC ve EVENT içerikler + kendi gizlenmiş içerikleri.
 *  - Moderatör (organizatör): hepsi.
 * Dosyalar `/api/dosya/:id` üzerinden aynı kuralla verilir (canAccessMediaFile). Yetkisiz istek 404 alır.
 * Bildirim eşiğini aşan içerik moderasyona kadar otomatik gizlenir.
 */

const PAGE_SIZE = 24;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

const id = (value: unknown, message = "Kayıt bulunamadı.") => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw errors.notFound(message);
  return parsed.data;
};

async function loadEvent(eventId: string) {
  const event = await db.event.findUnique({
    where: { id: id(eventId, "Etkinlik bulunamadı.") },
    select: { id: true, slug: true, name: true, status: true, settings: true },
  });
  if (!event) throw errors.notFound("Etkinlik bulunamadı.");
  return { ...event, config: parseEventSettings(event.settings) };
}

const isMember = (actor: Actor | null, eventId: string) => !!actor && hasEventPermission(actor, eventId, "event.viewInternal");
const isModerator = (actor: Actor | null, eventId: string) => !!actor && hasEventPermission(actor, eventId, "media.moderate");

function visibilityWhere(actor: Actor | null, event: { id: string; status: string }): Prisma.MediaItemWhereInput {
  if (isModerator(actor, event.id)) return { eventId: event.id };
  if (isMember(actor, event.id)) {
    return { eventId: event.id, OR: [{ status: "VISIBLE" }, { uploaderId: actor!.userId }] };
  }
  if (event.status === "DRAFT") return { id: ZERO_UUID }; // taslak etkinliğin medyası dışarıya kapalı
  return { eventId: event.id, status: "VISIBLE", visibility: "PUBLIC" };
}

// ───────────── Albümler ─────────────

const albumSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
  visibility: z.enum(["PUBLIC", "EVENT"]).default("EVENT"),
});

export async function saveAlbum(actor: Actor, eventId: string, albumId: string | null, input: unknown) {
  const event = await loadEvent(eventId);
  assertEventPermission(actor, event.id, "media.moderate");
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
  const data = parseInput(albumSchema, input);
  return db.$transaction(async (tx) => {
    let albumIdSaved: string;
    if (albumId) {
      const updated = await tx.mediaAlbum.updateMany({ where: { id: id(albumId), eventId: event.id }, data });
      if (!updated.count) throw errors.notFound("Albüm bulunamadı.");
      albumIdSaved = albumId;
    } else {
      albumIdSaved = (await tx.mediaAlbum.create({ data: { ...data, eventId: event.id, createdById: actor.userId }, select: { id: true } })).id;
    }
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: albumId ? "media.album.update" : "media.album.create", entityType: "MediaAlbum", entityId: albumIdSaved });
    return { id: albumIdSaved };
  });
}

export async function listAlbums(actor: Actor | null, eventId: string) {
  const event = await loadEvent(eventId);
  const visible = visibilityWhere(actor, event);
  const albums = await db.mediaAlbum.findMany({
    where: { eventId: event.id, ...(isMember(actor, event.id) ? {} : { visibility: "PUBLIC" }) },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, description: true, visibility: true, _count: { select: { items: { where: visible } } } },
  });
  return albums.map((a) => ({ ...a, itemCount: a._count.items }));
}

// ───────────── Paylaşım ─────────────

const shareSchema = z.object({
  caption: z.string().trim().max(1000).default(""),
  visibility: z.enum(["PUBLIC", "EVENT"]).default("EVENT"),
  albumId: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().default(null)),
  tagUserIds: z.array(z.uuid()).max(30).default([]),
  tagTeamIds: z.array(z.uuid()).max(10).default([]),
});

const videoSchema = shareSchema.extend({
  videoUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => {
      try {
        const u = new URL(v);
        return u.protocol === "https:" && /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(u.hostname);
      } catch {
        return false;
      }
    }, "Yalnızca https YouTube veya Vimeo bağlantısı kabul edilir."),
});

async function checkShare(tx: Db, actor: Actor, event: Awaited<ReturnType<typeof loadEvent>>, data: z.infer<typeof shareSchema>) {
  if (data.visibility === "PUBLIC" && !isModerator(actor, event.id) && !event.config.media.participantsCanPostPublic) {
    throw errors.validation("Bu etkinlikte yalnızca etkinlik içi paylaşım yapılabilir.", { visibility: ["Herkese açık paylaşım kapalı."] });
  }
  if (data.albumId) {
    const album = await tx.mediaAlbum.findFirst({ where: { id: data.albumId, eventId: event.id }, select: { visibility: true } });
    if (!album) throw errors.validation("Albüm bulunamadı.", { albumId: ["Albüm bulunamadı."] });
    if (album.visibility === "EVENT" && data.visibility === "PUBLIC") {
      throw errors.validation("Etkinliğe özel albüme herkese açık içerik eklenemez.", { visibility: ["Albüm etkinliğe özel."] });
    }
  }
  // Etiketlenen kişi ve takımlar bu etkinliğe ait olmalı (başka etkinlikten kişi etiketlenemez).
  if (data.tagUserIds.length) {
    const members = await tx.eventMember.findMany({ where: { eventId: event.id, isActive: true, userId: { in: data.tagUserIds } }, select: { userId: true }, distinct: ["userId"] });
    if (members.length !== new Set(data.tagUserIds).size) throw errors.validation("Etiketlenen kişi etkinlik üyesi değil.", { tagUserIds: ["Geçersiz etiket."] });
  }
  if (data.tagTeamIds.length) {
    const teams = await tx.team.count({ where: { eventId: event.id, isActive: true, id: { in: data.tagTeamIds } } });
    if (teams !== new Set(data.tagTeamIds).size) throw errors.validation("Etiketlenen takım bulunamadı.", { tagTeamIds: ["Geçersiz etiket."] });
  }
}

async function writeTags(tx: Db, itemId: string, data: { tagUserIds: string[]; tagTeamIds: string[] }) {
  const rows = [
    ...[...new Set(data.tagUserIds)].map((userId) => ({ itemId, userId })),
    ...[...new Set(data.tagTeamIds)].map((teamId) => ({ itemId, teamId })),
  ];
  if (rows.length) await tx.mediaTag.createMany({ data: rows, skipDuplicates: true });
}

function assertCanPost(actor: Actor, event: { id: string; status: string }) {
  assertEventPermission(actor, event.id, "media.post");
  if (event.status !== "PUBLISHED") throw errors.conflict("Paylaşım yalnızca yayındaki etkinlikte yapılabilir.");
}

export async function uploadPhoto(actor: Actor, eventId: string, input: unknown, file: File | null) {
  const event = await loadEvent(eventId);
  assertCanPost(actor, event);
  const data = parseInput(shareSchema, input);
  if (!file) throw errors.validation("Fotoğraf seçin.", { file: ["Fotoğraf seçin."] });
  const valid = await validateUpload(file, { maxBytes: event.config.media.photoMaxMb * 1024 * 1024, allowed: ["png", "jpeg", "webp"], field: "file" });
  const image = await processPhoto(valid);

  const fileVisibility = data.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE";
  const discards: Array<() => Promise<void>> = [];
  try {
    return await db.$transaction(async (tx) => {
      await checkShare(tx, actor, event, data);
      const full = await storeFile(tx, image.full, { ownerId: actor.userId, purpose: "MEDIA_PHOTO", visibility: fileVisibility });
      discards.push(full.discard);
      const thumb = await storeFile(tx, image.thumb, { ownerId: actor.userId, purpose: "MEDIA_PHOTO", visibility: fileVisibility });
      discards.push(thumb.discard);
      const item = await tx.mediaItem.create({
        data: {
          eventId: event.id,
          albumId: data.albumId,
          uploaderId: actor.userId,
          kind: "PHOTO",
          fileId: full.record.id,
          thumbFileId: thumb.record.id,
          width: image.width,
          height: image.height,
          caption: data.caption,
          visibility: data.visibility,
        },
        select: { id: true },
      });
      await writeTags(tx, item.id, data);
      await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.upload", entityType: "MediaItem", entityId: item.id, metadata: { visibility: data.visibility } });
      return item;
    });
  } catch (error) {
    await Promise.allSettled(discards.map((d) => d()));
    throw error;
  }
}

export async function addVideo(actor: Actor, eventId: string, input: unknown) {
  const event = await loadEvent(eventId);
  assertCanPost(actor, event);
  const data = parseInput(videoSchema, input);
  return db.$transaction(async (tx) => {
    await checkShare(tx, actor, event, data);
    const item = await tx.mediaItem.create({
      data: { eventId: event.id, albumId: data.albumId, uploaderId: actor.userId, kind: "VIDEO", videoUrl: data.videoUrl, caption: data.caption, visibility: data.visibility },
      select: { id: true },
    });
    await writeTags(tx, item.id, data);
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.video", entityType: "MediaItem", entityId: item.id });
    return item;
  });
}

export async function deleteMediaItem(actor: Actor, eventId: string, itemId: string) {
  const event = await loadEvent(eventId);
  const item = await db.mediaItem.findFirst({
    where: { id: id(itemId), eventId: event.id },
    select: { id: true, uploaderId: true, file: { select: { id: true, storageKey: true } }, thumb: { select: { id: true, storageKey: true } } },
  });
  if (!item) throw errors.notFound("İçerik bulunamadı.");
  if (item.uploaderId !== actor.userId && !isModerator(actor, event.id)) throw errors.notFound("İçerik bulunamadı.");
  if (event.status === "ARCHIVED" && !isModerator(actor, event.id)) throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
  await db.$transaction(async (tx) => {
    await tx.mediaItem.delete({ where: { id: item.id } });
    const fileIds = [item.file?.id, item.thumb?.id].filter((x): x is string => !!x);
    if (fileIds.length) await tx.storedFile.updateMany({ where: { id: { in: fileIds } }, data: { deletedAt: new Date() } });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.delete", entityType: "MediaItem", entityId: item.id });
  });
  await Promise.allSettled([item.file?.storageKey, item.thumb?.storageKey].filter((k): k is string => !!k).map((k) => deleteObject(k)));
}

// ───────────── Listeleme ─────────────

const filterSchema = z.object({
  albumId: z.uuid().optional().catch(undefined),
  teamId: z.uuid().optional().catch(undefined),
  userId: z.uuid().optional().catch(undefined),
  kind: z.enum(["PHOTO", "VIDEO"]).optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
});

export type MediaFilter = z.input<typeof filterSchema>;

export async function listMedia(actor: Actor | null, eventId: string, filter: MediaFilter = {}) {
  const event = await loadEvent(eventId);
  const f = filterSchema.parse(filter);
  const where: Prisma.MediaItemWhereInput = {
    AND: [
      visibilityWhere(actor, event),
      f.albumId ? { albumId: f.albumId } : {},
      f.kind ? { kind: f.kind } : {},
      f.teamId ? { tags: { some: { teamId: f.teamId } } } : {},
      f.userId ? { tags: { some: { userId: f.userId } } } : {},
      f.from ? { createdAt: { gte: new Date(`${f.from}T00:00:00+03:00`) } } : {},
      f.to ? { createdAt: { lt: new Date(new Date(`${f.to}T00:00:00+03:00`).getTime() + 86_400_000) } } : {},
    ],
  };
  const [items, total] = await Promise.all([
    db.mediaItem.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, kind: true, fileId: true, thumbFileId: true, videoUrl: true, width: true, height: true, caption: true,
        visibility: true, status: true, createdAt: true,
        uploader: { select: { id: true, fullName: true } },
        album: { select: { id: true, title: true } },
        _count: { select: { likes: true, comments: { where: { status: "VISIBLE" } } } },
        likes: actor ? { where: { userId: actor.userId }, select: { userId: true } } : false,
      },
    }),
    db.mediaItem.count({ where }),
  ]);
  return {
    event: { id: event.id, name: event.name, slug: event.slug, status: event.status },
    canPost: !!actor && hasEventPermission(actor, event.id, "media.post") && event.status === "PUBLISHED",
    canModerate: isModerator(actor, event.id),
    canPostPublic: isModerator(actor, event.id) || event.config.media.participantsCanPostPublic,
    page: f.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    total,
    items: items.map(({ likes, _count, ...rest }) => ({
      ...rest,
      likeCount: _count.likes,
      commentCount: _count.comments,
      likedByMe: Array.isArray(likes) && likes.length > 0,
    })),
  };
}

export async function getMediaItem(actor: Actor | null, eventId: string, itemId: string) {
  const event = await loadEvent(eventId);
  const moderator = isModerator(actor, event.id);
  const item = await db.mediaItem.findFirst({
    where: { AND: [{ id: id(itemId, "İçerik bulunamadı.") }, visibilityWhere(actor, event)] },
    select: {
      id: true, kind: true, fileId: true, thumbFileId: true, videoUrl: true, width: true, height: true, caption: true,
      visibility: true, status: true, moderationNote: true, createdAt: true,
      uploader: { select: { id: true, fullName: true } },
      album: { select: { id: true, title: true } },
      tags: { select: { id: true, user: { select: { id: true, fullName: true } }, team: { select: { id: true, name: true } } } },
      comments: {
        where: moderator ? {} : { OR: [{ status: "VISIBLE" }, ...(actor ? [{ authorId: actor.userId }] : [])] },
        orderBy: { createdAt: "asc" },
        select: { id: true, body: true, status: true, createdAt: true, author: { select: { id: true, fullName: true } } },
      },
      _count: { select: { likes: true } },
      likes: actor ? { where: { userId: actor.userId }, select: { userId: true } } : false,
    },
  });
  if (!item) throw errors.notFound("İçerik bulunamadı.");
  const { likes, _count, ...rest } = item;
  return {
    event: { id: event.id, name: event.name, slug: event.slug, status: event.status },
    item: { ...rest, likeCount: _count.likes, likedByMe: Array.isArray(likes) && likes.length > 0 },
    canInteract: isMember(actor, event.id) && event.status === "PUBLISHED",
    canModerate: moderator,
    canDelete: !!actor && (moderator || item.uploader?.id === actor.userId),
  };
}

/** Etiketleme için seçilebilecek kişi ve takımlar (yalnızca etkinlik üyelerine). */
export async function getTagOptions(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "media.post");
  const [members, teams] = await Promise.all([
    db.eventMember.findMany({ where: { eventId, isActive: true }, select: { user: { select: { id: true, fullName: true } } }, distinct: ["userId"], orderBy: { user: { fullName: "asc" } } }),
    db.team.findMany({ where: { eventId, isActive: true }, select: { id: true, name: true }, orderBy: { number: "asc" } }),
  ]);
  return { users: members.map((m) => m.user), teams };
}

// ───────────── Etkileşim ─────────────

/** Etkileşim yalnızca görebildiği içerikte ve etkinlik yayındayken. */
async function loadInteractable(actor: Actor, eventId: string, itemId: string) {
  const event = await loadEvent(eventId);
  assertEventPermission(actor, event.id, "media.post");
  if (event.status !== "PUBLISHED") throw errors.conflict("Etkinlik arşivlendiği için etkileşim kapalı.");
  const item = await db.mediaItem.findFirst({ where: { AND: [{ id: id(itemId, "İçerik bulunamadı.") }, visibilityWhere(actor, event)] }, select: { id: true } });
  if (!item) throw errors.notFound("İçerik bulunamadı.");
  return { event, itemId: item.id };
}

export async function toggleLike(actor: Actor, eventId: string, itemId: string) {
  const { itemId: idOk } = await loadInteractable(actor, eventId, itemId);
  const removed = await db.mediaLike.deleteMany({ where: { itemId: idOk, userId: actor.userId } });
  if (removed.count) return { liked: false };
  await db.mediaLike.createMany({ data: [{ itemId: idOk, userId: actor.userId }], skipDuplicates: true });
  return { liked: true };
}

const commentSchema = z.object({ body: z.string().trim().min(1, "Yorum boş olamaz.").max(1000) });

export async function addComment(actor: Actor, eventId: string, itemId: string, input: unknown) {
  const { event, itemId: idOk } = await loadInteractable(actor, eventId, itemId);
  const { body } = parseInput(commentSchema, input);
  return db.$transaction(async (tx) => {
    const c = await tx.mediaComment.create({ data: { itemId: idOk, authorId: actor.userId, body }, select: { id: true } });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.comment", entityType: "MediaComment", entityId: c.id });
    return c;
  });
}

export async function deleteComment(actor: Actor, eventId: string, commentId: string) {
  const event = await loadEvent(eventId);
  const comment = await db.mediaComment.findFirst({ where: { id: id(commentId), item: { eventId: event.id } }, select: { id: true, authorId: true } });
  if (!comment || (comment.authorId !== actor.userId && !isModerator(actor, event.id))) throw errors.notFound("Yorum bulunamadı.");
  await db.$transaction(async (tx) => {
    await tx.mediaComment.delete({ where: { id: comment.id } });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.comment.delete", entityType: "MediaComment", entityId: comment.id });
  });
}

const reportSchema = z.object({
  reason: z.string().trim().min(5, "Gerekçe en az 5 karakter olmalı.").max(500),
  commentId: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable().default(null)),
});

/**
 * Uygunsuz içerik bildirimi. Aynı kişi aynı içeriği bir kez (açıkken) bildirebilir — kısmi benzersiz indeks.
 * Açık bildirim sayısı eşiğe ulaşınca içerik moderasyona kadar gizlenir.
 */
export async function reportContent(actor: Actor, eventId: string, itemId: string, input: unknown) {
  const { event, itemId: idOk } = await loadInteractable(actor, eventId, itemId);
  const data = parseInput(reportSchema, input);
  if (data.commentId) {
    const c = await db.mediaComment.count({ where: { id: data.commentId, itemId: idOk } });
    if (!c) throw errors.notFound("Yorum bulunamadı.");
  }
  return db.$transaction(async (tx) => {
    const existing = await tx.mediaReport.count({ where: { itemId: idOk, commentId: data.commentId, reporterId: actor.userId, status: "OPEN" } });
    if (existing) throw errors.conflict("Bu içeriği zaten bildirdiniz; moderatör inceleyecek.");
    const report = await tx.mediaReport.create({ data: { itemId: idOk, commentId: data.commentId, reporterId: actor.userId, reason: data.reason }, select: { id: true } });
    const open = await tx.mediaReport.count({ where: { itemId: idOk, commentId: data.commentId, status: "OPEN" } });
    let autoHidden = false;
    if (open >= event.config.media.autoHideReports) {
      if (data.commentId) await tx.mediaComment.update({ where: { id: data.commentId }, data: { status: "HIDDEN" } });
      else await tx.mediaItem.update({ where: { id: idOk }, data: { status: "HIDDEN", moderationNote: "Bildirim eşiği aşıldı; moderasyon bekliyor." } });
      autoHidden = true;
    }
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.report", entityType: "MediaReport", entityId: report.id, metadata: { autoHidden } });
    return { autoHidden };
  });
}

// ───────────── Moderasyon ─────────────

const moderateSchema = z.object({
  status: z.enum(["VISIBLE", "HIDDEN"]),
  note: z.string().trim().max(500).default(""),
});

export async function moderateItem(actor: Actor, eventId: string, itemId: string, input: unknown) {
  const event = await loadEvent(eventId);
  assertEventPermission(actor, event.id, "media.moderate");
  const data = parseInput(moderateSchema, input);
  await db.$transaction(async (tx) => {
    const updated = await tx.mediaItem.updateMany({
      where: { id: id(itemId), eventId: event.id },
      data: { status: data.status, moderatedById: actor.userId, moderatedAt: new Date(), moderationNote: data.note || null },
    });
    if (!updated.count) throw errors.notFound("İçerik bulunamadı.");
    // İçerik hakkındaki açık bildirimler kapanır.
    await tx.mediaReport.updateMany({
      where: { itemId, commentId: null, status: "OPEN" },
      data: { status: data.status === "HIDDEN" ? "RESOLVED" : "DISMISSED", resolvedById: actor.userId, resolvedAt: new Date(), resolution: data.note || null },
    });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.moderate", entityType: "MediaItem", entityId: itemId, metadata: { status: data.status } });
  });
}

export async function moderateComment(actor: Actor, eventId: string, commentId: string, input: unknown) {
  const event = await loadEvent(eventId);
  assertEventPermission(actor, event.id, "media.moderate");
  const data = parseInput(moderateSchema, input);
  await db.$transaction(async (tx) => {
    const updated = await tx.mediaComment.updateMany({ where: { id: id(commentId), item: { eventId: event.id } }, data: { status: data.status } });
    if (!updated.count) throw errors.notFound("Yorum bulunamadı.");
    await tx.mediaReport.updateMany({
      where: { commentId, status: "OPEN" },
      data: { status: data.status === "HIDDEN" ? "RESOLVED" : "DISMISSED", resolvedById: actor.userId, resolvedAt: new Date(), resolution: data.note || null },
    });
    await writeAudit(tx, { actorId: actor.userId, eventId: event.id, action: "media.comment.moderate", entityType: "MediaComment", entityId: commentId, metadata: { status: data.status } });
  });
}

export async function listOpenReports(actor: Actor, eventId: string) {
  assertEventPermission(actor, eventId, "media.moderate");
  return db.mediaReport.findMany({
    where: { status: "OPEN", item: { eventId } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, reason: true, createdAt: true,
      reporter: { select: { fullName: true } },
      item: { select: { id: true, kind: true, caption: true, status: true, thumbFileId: true, uploader: { select: { fullName: true } } } },
      comment: { select: { id: true, body: true, status: true, author: { select: { fullName: true } } } },
    },
  });
}

// ───────────── Canlı paylaşım duvarı ─────────────

/** Büyük ekran duvarı: yalnızca herkese açık ve görünür fotoğraflar, yayındaki etkinlik. */
export async function getWall(slug: string, sinceIso?: string | null) {
  const event = await db.event.findUnique({ where: { slug }, select: { id: true, name: true, status: true } });
  if (!event || event.status === "DRAFT") throw errors.notFound("Etkinlik bulunamadı.");
  const since = sinceIso && !Number.isNaN(Date.parse(sinceIso)) ? new Date(sinceIso) : null;
  const items = await db.mediaItem.findMany({
    where: { eventId: event.id, kind: "PHOTO", visibility: "PUBLIC", status: "VISIBLE", ...(since ? { createdAt: { gt: since } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, fileId: true, thumbFileId: true, caption: true, createdAt: true, width: true, height: true, uploader: { select: { fullName: true } } },
  });
  return {
    event: { name: event.name },
    items: items.map((i) => ({
      id: i.id,
      src: `/api/dosya/${i.fileId}`,
      thumb: `/api/dosya/${i.thumbFileId}`,
      caption: i.caption,
      author: i.uploader?.fullName ?? "",
      width: i.width,
      height: i.height,
      createdAt: i.createdAt.toISOString(),
    })),
  };
}

// ───────────── Dosya erişimi ─────────────

/** `/api/dosya/:id` için: medya dosyasını görebilir mi? Görünürlük kuralı listeleme ile aynıdır. */
export async function canAccessMediaFile(actor: Actor | null, fileId: string): Promise<boolean> {
  const item = await db.mediaItem.findFirst({
    where: { OR: [{ fileId }, { thumbFileId: fileId }] },
    select: { id: true, event: { select: { id: true, status: true } } },
  });
  if (!item) return false;
  const visible = await db.mediaItem.count({ where: { AND: [{ id: item.id }, visibilityWhere(actor, item.event)] } });
  return visible > 0;
}

/** Sponsor logosu: herkese açık sponsor ve taslak olmayan etkinlik; aksi halde organizatör. */
export async function canAccessSponsorLogo(actor: Actor | null, fileId: string): Promise<boolean> {
  const sponsor = await db.sponsor.findUnique({ where: { logoFileId: fileId }, select: { isPublic: true, event: { select: { id: true, status: true } } } });
  if (!sponsor) return false;
  if (sponsor.isPublic && sponsor.event.status !== "DRAFT") return true;
  return !!actor && hasEventPermission(actor, sponsor.event.id, "organization.manage");
}
