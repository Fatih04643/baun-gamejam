import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/csp";

/**
 * Her sayfa isteğinde yeni bir CSP nonce'u üretir. Next.js nonce'u istek başlığındaki CSP'den okuyup
 * kendi betiklerine otomatik ekler (tüm sayfalar oturum okuduğu için dinamik işlenir).
 * Yalnızca başlık ekler; yetki kontrolü burada değil, servis katmanında yapılır.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV === "development",
    https: (process.env.APP_URL ?? "").startsWith("https://"),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // API yanıtları JSON/dosyadır; izole oyun dosyaları kendi "sandbox" CSP'sini taşır.
      source: "/((?!api/|oyun-calistir/|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
