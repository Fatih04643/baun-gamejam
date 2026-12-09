import "server-only";
import { unstable_rethrow } from "next/navigation";
import { toPublicError, type ErrorCode, type FieldErrors } from "./errors";

/** Server Action'ların istemciye döndürdüğü tek tip sonuç. */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fieldErrors?: FieldErrors } };

/**
 * Server Action gövdesini sarar: AppError'ları kullanıcı dostu sonuca çevirir,
 * Next.js'in redirect/notFound sinyallerini ise olduğu gibi iletir.
 */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    unstable_rethrow(error);
    const { code, message, fieldErrors } = toPublicError(error);
    return { ok: false, error: { code, message, fieldErrors } };
  }
}
