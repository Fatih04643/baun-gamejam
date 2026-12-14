import "server-only";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { unzipSync } from "fflate";
import { getEnv } from "@/server/env";
import { errors } from "@/server/errors";
import { deleteObject, putObject } from "@/server/storage";
import { BUILD_MIME, sanitizeBuildPath, stripCommonRoot } from "./jam.rules";

/**
 * HTML5 oyun arşivi işleme ve izole oynatma (madde 12, kabul testi 23).
 *
 * Arşiv açılırken:
 *  - Toplam ve dosya başına açılmış boyut, dosya sayısı sınırlanır (zip bombası).
 *  - Yol geçişi ("../", mutlak yol), gizli dosyalar ve izin verilmeyen uzantılar reddedilir.
 *  - Dosyalar kullanıcı adıyla değil rastgele depolama anahtarıyla saklanır.
 *
 * Oynatma:
 *  - Oyun dosyaları ayrı bir yoldan (/oyun-calistir/<imzalı token>/...) ve `Content-Security-Policy: sandbox allow-scripts`
 *    başlığıyla sunulur → belge "opak köken"de çalışır: uygulamanın çerezlerine, localStorage'ına, DOM'una erişemez,
 *    üst sayfayı yönlendiremez, form gönderemez, açılır pencere açamaz.
 *  - Oturum çerezi kullanılmaz; erişim yalnızca kısa ömürlü HMAC imzalı token ile verilir.
 *  - Dış ağ erişimi CSP ile kapalıdır (connect-src 'self').
 */

export const BUILD_LIMITS = { maxFiles: 1000, maxTotalBytes: 150 * 1024 * 1024, maxFileBytes: 60 * 1024 * 1024 };

export interface ExtractedFile {
  path: string;
  data: Uint8Array;
  mimeType: string;
}

/** ZIP'i doğrular ve açar. index.html yoksa `isHtml5: false` (yalnızca indirilebilir dosya olarak saklanır). */
export function extractHtml5Build(zip: Uint8Array): { isHtml5: boolean; files: ExtractedFile[]; rejected: string[] } {
  let declaredTotal = 0;
  let count = 0;
  const rejected: string[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, {
      filter: (file) => {
        if (file.name.endsWith("/")) return false;
        count++;
        if (count > BUILD_LIMITS.maxFiles) throw errors.validation(`Arşivde en fazla ${BUILD_LIMITS.maxFiles} dosya olabilir.`);
        if (!sanitizeBuildPath(file.name)) {
          rejected.push(file.name.slice(0, 100));
          return false;
        }
        if (file.originalSize > BUILD_LIMITS.maxFileBytes) throw errors.validation(`"${file.name.slice(0, 80)}" çok büyük.`);
        declaredTotal += file.originalSize;
        if (declaredTotal > BUILD_LIMITS.maxTotalBytes) throw errors.validation("Arşivin açılmış boyutu çok büyük.");
        return true;
      },
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error as { code: unknown }).code === "VALIDATION") throw error;
    throw errors.validation("ZIP arşivi okunamadı veya bozuk.");
  }

  // Bildirilen boyutla gerçek boyut tutarlı olmalı (sahte başlıklı zip bombası).
  let actualTotal = 0;
  for (const data of Object.values(entries)) actualTotal += data.length;
  if (actualTotal > BUILD_LIMITS.maxTotalBytes) throw errors.validation("Arşivin açılmış boyutu çok büyük.");

  const list = Object.entries(entries);
  const { paths } = stripCommonRoot(list.map(([name]) => sanitizeBuildPath(name)!));
  const files = list.map(([, data], i) => {
    const path = paths[i]!;
    return { path, data, mimeType: BUILD_MIME[path.split(".").pop()!.toLowerCase()]! };
  });
  const isHtml5 = files.some((f) => f.path.toLowerCase() === "index.html");
  return { isHtml5, files: isHtml5 ? files : [], rejected };
}

/** Açılmış dosyaları depoya yazar; transaction başarısız olursa `discard` ile geri alınır. */
export async function storeBuildFiles(files: readonly ExtractedFile[]) {
  const stored: Array<{ path: string; storageKey: string; mimeType: string; sizeBytes: number }> = [];
  const discard = async () => {
    await Promise.all(stored.map((s) => deleteObject(s.storageKey).catch(() => undefined)));
  };
  try {
    for (const f of files) {
      const storageKey = `game-build/${randomUUID()}`;
      await putObject(storageKey, Buffer.from(f.data));
      stored.push({ path: f.path, storageKey, mimeType: f.mimeType, sizeBytes: f.data.length });
    }
  } catch (error) {
    await discard();
    throw error;
  }
  return { stored, discard };
}

// ───────────────────────────── İmzalı oynatma bağlantısı ─────────────────────────────

const globalSecret = globalThis as unknown as { __playSecret?: Buffer };

function secret(): Buffer {
  const configured = getEnv().APP_SECRET;
  if (configured) return Buffer.from(configured);
  // Üretimde süreç başına rastgele anahtar kabul edilmez (birden fazla örnekte bağlantılar çalışmaz, yeniden başlatmada geçersizleşir).
  if (process.env.NODE_ENV === "production") throw new Error("Üretimde APP_SECRET ortam değişkeni zorunludur.");
  // Geliştirme: süreç başına rastgele anahtar (üretimde APP_SECRET zorunlu).
  globalSecret.__playSecret ??= randomBytes(32);
  return globalSecret.__playSecret;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(`play:${payload}`).digest("base64url");

/** `<versionId>.<sonGeçerlilik>.<imza>` — URL yolunda kullanılır, çerez gerektirmez. */
export function createPlayToken(versionId: string, ttlSeconds = 4 * 3600): string {
  const payload = `${versionId}.${Math.floor(Date.now() / 1000) + ttlSeconds}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyPlayToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [versionId, exp, signature] = parts as [string, string, string];
  if (!/^[0-9a-f-]{36}$/.test(versionId) || !/^\d{1,12}$/.test(exp)) return null;
  const expected = Buffer.from(sign(`${versionId}.${exp}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(exp) * 1000 < Date.now()) return null;
  return versionId;
}

/**
 * Oyun belgesi için CSP: opak köken (sandbox → çerez/localStorage/üst pencere erişimi yok) ve tüm kaynaklar
 * yalnızca bu sürümün kendi klasöründen (`base`) yüklenebilir; uygulamanın API'lerine veya dış sitelere istek atılamaz.
 */
export function playCsp(base: string): string {
  return [
    "sandbox allow-scripts allow-pointer-lock",
    `default-src ${base} data: blob:`,
    `script-src ${base} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:`,
    `style-src ${base} 'unsafe-inline'`,
    `img-src ${base} data: blob:`,
    `media-src ${base} data: blob:`,
    `font-src ${base} data:`,
    `connect-src ${base} data: blob:`,
    `worker-src ${base} blob:`,
    "frame-src 'none'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}
