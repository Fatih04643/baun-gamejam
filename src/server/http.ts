import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { errors, toPublicError } from "./errors";
import { getEnv } from "./env";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF koruması: durum değiştiren isteklerde Origin başlığı uygulamanın kendi kökeni olmalıdır.
 * (Server Action'lar Next.js tarafından aynı şekilde korunur; bu kontrol Route Handler'lar içindir.)
 */
export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method)) return;
  const origin = request.headers.get("origin");
  const expected = new URL(getEnv().APP_URL).origin;
  if (!origin || origin !== expected) {
    throw errors.forbidden("İstek kaynağı doğrulanamadı.");
  }
}

/** İstemci IP adresi (güvenilir ters vekil sunucu arkasında ilk X-Forwarded-For değeri). */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "unknown";
}

type Handler<C> = (request: NextRequest, context: C) => Promise<Response>;

/** Route Handler sarmalayıcısı: CSRF kontrolü + merkezi hata yanıtı. */
export function route<C>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      const { status, ...body } = toPublicError(error);
      return NextResponse.json({ error: body }, { status });
    }
  };
}
