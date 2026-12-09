import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "../db";
import { errors } from "../errors";
import { getCurrentSession, type CurrentSession, type SessionUser } from "./session";
import {
  hasEventPermission,
  hasGlobalPermission,
  type Actor,
  type EventPermission,
  type GlobalPermission,
} from "./permissions";

/** Oturum açmış kullanıcıyı ve tüm aktif etkinlik rollerini yükler (istek başına bir kez). */
export const getActor = cache(async (user: SessionUser): Promise<Actor> => {
  const roles = await db.eventMember.findMany({
    where: { userId: user.id, isActive: true },
    select: { eventId: true, role: true, isActive: true },
  });
  return { userId: user.id, isSystemAdmin: user.isSystemAdmin, roles };
});

interface RequireOptions {
  /** Geçici şifreyle giriş yapan kullanıcı yalnızca şifre değiştirme işlemine erişebilir. */
  allowPendingPasswordChange?: boolean;
}

/** Server Action / Route Handler içinde: oturum yoksa UNAUTHENTICATED fırlatır. */
export async function requireSession(options: RequireOptions = {}): Promise<CurrentSession> {
  const session = await getCurrentSession();
  if (!session) throw errors.unauthenticated();
  if (session.user.mustChangePassword && !options.allowPendingPasswordChange) {
    throw errors.forbidden("Devam etmeden önce şifrenizi değiştirmelisiniz.");
  }
  return session;
}

/** Sayfa (Server Component) içinde: oturum yoksa giriş sayfasına yönlendirir. */
export async function requirePageSession(): Promise<CurrentSession> {
  const session = await getCurrentSession();
  if (!session) redirect("/giris");
  if (session.user.mustChangePassword) redirect("/hesap/sifre?zorunlu=1");
  return session;
}

export async function requireEventPermission(eventId: string, permission: EventPermission) {
  const session = await requireSession();
  const actor = await getActor(session.user);
  if (!hasEventPermission(actor, eventId, permission)) throw errors.forbidden();
  return { session, actor };
}

export async function requireGlobalPermission(permission: GlobalPermission) {
  const session = await requireSession();
  const actor = await getActor(session.user);
  if (!hasGlobalPermission(actor, permission)) throw errors.forbidden();
  return { session, actor };
}
