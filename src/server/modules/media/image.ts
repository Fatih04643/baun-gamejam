import "server-only";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { errors } from "@/server/errors";
import type { ValidatedFile } from "@/server/files";

/**
 * Yüklenen fotoğrafın sunucuda YENİDEN KODLANMASI (madde 15, 24):
 *  - Görsel yeniden çizilip WebP olarak kaydedilir: EXIF/GPS konumu ve gömülü veriler silinir, görsel içine
 *    gizlenmiş içerik (polyglot dosya) yeniden kodlamada kaybolur.
 *  - Piksel sınırı (decompression bomb), boyut küçültme ve küçük resim (görsel optimizasyonu).
 *  - Yönlendirme EXIF'ten uygulanır (rotate) ve sonra metadata atılır.
 */
const MAX_INPUT_PIXELS = 40_000_000;

export interface ProcessedImage {
  full: ValidatedFile;
  thumb: ValidatedFile;
  width: number;
  height: number;
}

function toValidated(buffer: Buffer, name: string): ValidatedFile {
  return {
    buffer,
    mimeType: "image/webp",
    originalName: name,
    sizeBytes: buffer.length,
    sha256: createHash("sha256").update(buffer).digest("hex"),
  };
}

export async function processPhoto(input: ValidatedFile): Promise<ProcessedImage> {
  const baseName = input.originalName.replace(/\.[^.]+$/, "") || "foto";
  try {
    const pipeline = sharp(input.buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).rotate();
    const { data: full, info } = await pipeline
      .clone()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await pipeline
      .clone()
      .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
    return {
      full: toValidated(full, `${baseName}.webp`),
      thumb: toValidated(thumb, `${baseName}-kucuk.webp`),
      width: info.width,
      height: info.height,
    };
  } catch {
    throw errors.validation("Görsel işlenemedi; dosya bozuk veya çok büyük.", { file: ["Görsel işlenemedi."] });
  }
}
