import "server-only";
import type { Db } from "@/server/db";
import { errors } from "@/server/errors";
import { hasEventPermission, type Actor } from "@/server/auth/permissions";

/**
 * Eğitim modülünün ortak erişim kontrolleri. Oturum DAİMA eventId ile birlikte aranır;
 * başka etkinliğin oturum kimliği gönderilirse "bulunamadı" döner (IDOR koruması).
 */

export async function loadSession(client: Db, eventId: string, sessionId: string) {
  const session = await client.trainingSession.findFirst({
    where: { id: sessionId, eventId },
    include: {
      staff: { select: { id: true, userId: true, role: true } },
      event: { select: { status: true, name: true, settings: true } },
    },
  });
  if (!session) throw errors.notFound("Eğitim bulunamadı.");
  return session;
}

export type LoadedSession = Awaited<ReturnType<typeof loadSession>>;

export function isStaffOf(session: { staff: ReadonlyArray<{ userId: string }> }, userId: string): boolean {
  return session.staff.some((s) => s.userId === userId);
}

/** Organizatör veya oturumun görevli eğitmeni/yardımcı eğitmeni mi? */
export function canTeach(actor: Actor, eventId: string, session: { staff: ReadonlyArray<{ userId: string }> }): boolean {
  return (
    hasEventPermission(actor, eventId, "training.manage") ||
    (hasEventPermission(actor, eventId, "training.teach") && isStaffOf(session, actor.userId))
  );
}

/** Materyallere, soru-cevaba erişebilecek herkes: organizatör, görevli, etkinlik katılımcısı. */
export function canViewTraining(actor: Actor, eventId: string, session: { staff: ReadonlyArray<{ userId: string }> }): boolean {
  return canTeach(actor, eventId, session) || hasEventPermission(actor, eventId, "training.attend") ||
    hasEventPermission(actor, eventId, "training.teach");
}

export function assertWritable(event: { status: string }) {
  if (event.status === "ARCHIVED") throw errors.conflict("Arşivlenmiş etkinlik değiştirilemez.");
}
