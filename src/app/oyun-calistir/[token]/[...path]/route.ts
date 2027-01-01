import type { NextRequest } from "next/server";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";
import { getObject } from "@/server/storage";
import { playCsp, verifyPlayToken } from "@/server/modules/jam/build-archive";
import { sanitizeBuildPath } from "@/server/modules/jam/jam.rules";

/**
 * İzole HTML5 oyun sunucusu (madde 12, kabul testi 23).
 *  - Erişim yalnızca kısa ömürlü HMAC imzalı token ile; oturum çerezi okunmaz ve kullanılmaz.
 *  - Dosya yolu, veritabanındaki (versionId, path) eşleşmesiyle bulunur; disk yolu kullanıcıdan gelmez → yol geçişi yok.
 *  - Yanıtlar `Content-Security-Policy: sandbox allow-scripts` ile verilir: belge opak kökende çalışır, uygulamanın
 *    çerezlerine/depolamasına/DOM'una erişemez, üst sayfayı yönlendiremez, form gönderemez; yalnızca kendi klasöründen
 *    kaynak yükleyebilir.
 */
function notFound() {
  return new Response("Bulunamadı", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string; path: string[] }> }) {
  const { token, path } = await params;
  const versionId = verifyPlayToken(token);
  if (!versionId) return notFound();

  const requested = path.map((p) => decodeURIComponent(p)).join("/") || "index.html";
  const safePath = sanitizeBuildPath(requested);
  if (!safePath) return notFound();

  const file = await db.gameBuildFile.findUnique({
    where: { versionId_path: { versionId, path: safePath } },
    select: { storageKey: true, mimeType: true, sizeBytes: true },
  });
  if (!file) return notFound();

  let body: Buffer;
  try {
    body = await getObject(file.storageKey);
  } catch {
    return notFound();
  }

  // request.url ters vekil arkasında sunucunun iç adresidir (ör. 0.0.0.0:3000); tarayıcının gördüğü köken APP_URL'dir.
  const base = `${new URL(getEnv().APP_URL).origin}/oyun-calistir/${token}/`;
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(body.length),
      "Content-Security-Policy": playCsp(base),
      "X-Content-Type-Options": "nosniff",
      // CORP "same-origin" KULLANILMAZ: sandbox'lı belge opak kökendedir; kendi dosyalarını (js/css/wasm) çapraz köken
      // olarak ister ve CORP onları engellerdi. Erişim sınırı token + CSP ile sağlanır.
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "private, max-age=600",
    },
  });
}
