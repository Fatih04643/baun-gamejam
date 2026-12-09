import { errors } from "../errors";
import { hasEventPermission, type Actor, type EventPermission } from "./permissions";

/** Servis katmanında kullanılan yetki doğrulaması. */
export function assertEventPermission(actor: Actor, eventId: string, permission: EventPermission): void {
  if (!hasEventPermission(actor, eventId, permission)) throw errors.forbidden();
}
