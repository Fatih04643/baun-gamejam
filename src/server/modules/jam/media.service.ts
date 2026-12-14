import "server-only";
import { db } from "@/server/db";
import { errors } from "@/server/errors";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";
import { findMyMembership } from "./jam.access";
import { judgedVersionId } from "./games.service";

/**
 * Takım logosu, oyun kapağı, ekran görüntüleri ve oyun arşivi için erişim kararı.
 *  - Oyun YAYINLANMIŞSA görseller ve değerlendirilen sürümün arşivi herkese açıktır (oturum gerekmez).
 *  - Aksi halde yalnızca takım üyeleri ve yetkili personel (organizatör, jüri, destek veren eğitmen) erişir.
 *  - Yetkisiz istek 404 alır (dosyanın varlığı sızdırılmaz).
 */

type Target = { eventId: string; teamId: string; published: boolean; publicAllowed: boolean };

async function resolveTarget(fileId: string, purpose: string): Promise<Target | null> {
  switch (purpose) {
    case "TEAM_LOGO": {
      const team = await db.team.findUnique({ where: { logoFileId: fileId }, select: { id: true, eventId: true, game: { select: { publishedAt: true } } } });
      return team && { eventId: team.eventId, teamId: team.id, published: !!team.game?.publishedAt, publicAllowed: true };
    }
    case "GAME_COVER": {
      const game = await db.game.findUnique({ where: { coverFileId: fileId }, select: { eventId: true, teamId: true, publishedAt: true } });
      return game && { eventId: game.eventId, teamId: game.teamId, published: !!game.publishedAt, publicAllowed: true };
    }
    case "GAME_SCREENSHOT": {
      const shot = await db.gameScreenshot.findUnique({ where: { fileId }, select: { game: { select: { eventId: true, teamId: true, publishedAt: true } } } });
      return shot && { eventId: shot.game.eventId, teamId: shot.game.teamId, published: !!shot.game.publishedAt, publicAllowed: true };
    }
    case "GAME_BUILD": {
      const version = await db.gameVersion.findUnique({ where: { buildFileId: fileId }, select: { id: true, game: { select: { id: true, eventId: true, teamId: true, publishedAt: true } } } });
      if (!version) return null;
      // Herkese açık indirme yalnızca değerlendirilen (sunulan) sürüm için.
      const judged = version.game.publishedAt ? await judgedVersionId(db, version.game.id) : null;
      return { eventId: version.game.eventId, teamId: version.game.teamId, published: !!version.game.publishedAt, publicAllowed: judged === version.id };
    }
    default:
      return null;
  }
}

export async function canAccessJamFile(actor: Actor | null, fileId: string, purpose: string) {
  const target = await resolveTarget(fileId, purpose);
  if (!target) return false;
  if (target.published && target.publicAllowed) return true;
  if (!actor) return false;
  if (["team.manage", "jury.evaluate", "support.respond"].some((p) => hasEventPermission(actor, target.eventId, p as "team.manage"))) return true;
  const membership = await findMyMembership(db, actor, target.eventId);
  return membership?.teamId === target.teamId;
}

export const JAM_FILE_PURPOSES = ["TEAM_LOGO", "GAME_COVER", "GAME_SCREENSHOT", "GAME_BUILD"] as const;

export async function getJamFileForDownload(actor: Actor | null, fileId: string, purpose: string) {
  if (!(await canAccessJamFile(actor, fileId, purpose))) throw errors.notFound("Dosya bulunamadı.");
  const record = await db.storedFile.findFirst({ where: { id: fileId, deletedAt: null } });
  if (!record) throw errors.notFound("Dosya bulunamadı.");
  return record;
}
