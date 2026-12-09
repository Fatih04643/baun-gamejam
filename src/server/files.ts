import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { FilePurpose, FileVisibility } from "@/generated/prisma/enums";
import type { Db } from "./db";
import { errors } from "./errors";
import { deleteObject, putObject } from "./storage";

/**
 * Yükleme doğrulaması (OWASP File Upload Cheat Sheet):
 *  1. Boyut sınırı
 *  2. Uzantı/MIME'a değil, dosyanın İLK BAYTLARINA (magic number) göre tür tespiti
 *  3. PDF içinde çalıştırılabilir içerik (JavaScript, Launch, gömülü dosya) taraması
 *  4. Özgün dosya adı yalnızca görüntüleme için saklanır, temizlenir; diskte rastgele anahtar kullanılır
 */
export type AllowedKind = "pdf" | "png" | "jpeg" | "webp" | "zip";

const SIGNATURES: Record<AllowedKind, { mime: string; test: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  png: { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpeg: { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  /** Kaynak kodu arşivi ve Office belgeleri (pptx/docx da ZIP tabanlıdır). Sunucuda açılmaz, yalnızca indirilir. */
  zip: { mime: "application/zip", test: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
  webp: {
    mime: "image/webp",
    test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
};

/** PDF'lerde tarayıcıda/okuyucuda kod çalıştırabilen yapılar. */
const DANGEROUS_PDF_TOKENS = [/\/JavaScript/i, /\/JS\b/, /\/Launch/i, /\/EmbeddedFile/i, /\/OpenAction/i, /\/RichMedia/i];

export interface ValidatedFile {
  buffer: Buffer;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  sha256: string;
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "dosya";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").trim();
  return (cleaned || "dosya").slice(0, 200);
}

export async function validateUpload(
  file: File,
  rules: { maxBytes: number; allowed: readonly AllowedKind[]; field: string },
): Promise<ValidatedFile> {
  const fail = (message: string) => errors.validation(message, { [rules.field]: [message] });

  if (file.size === 0) throw fail("Dosya boş.");
  if (file.size > rules.maxBytes) {
    throw fail(`Dosya en fazla ${Math.round(rules.maxBytes / 1024 / 1024)} MB olabilir.`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = rules.allowed.find((k) => SIGNATURES[k].test(buffer));
  if (!kind) throw fail(`İzin verilen dosya türleri: ${rules.allowed.join(", ").toUpperCase()}.`);

  if (kind === "pdf") {
    const content = buffer.toString("latin1");
    if (DANGEROUS_PDF_TOKENS.some((re) => re.test(content))) {
      throw fail("Dosya güvenlik kontrolünden geçemedi (PDF içinde çalıştırılabilir içerik var).");
    }
  }

  return {
    buffer,
    mimeType: SIGNATURES[kind].mime,
    originalName: sanitizeFileName(file.name),
    sizeBytes: buffer.length,
    sha256: createHash("sha256").update(buffer).digest("hex"),
  };
}

export interface StoreOptions {
  ownerId?: string | null;
  purpose: FilePurpose;
  visibility: FileVisibility;
}

/**
 * Önce içeriği yazar, sonra kaydı oluşturur. Kayıt oluşturulamazsa (ör. transaction geri alınırsa)
 * çağıran taraf `discard` ile içeriği silmelidir.
 */
export async function storeFile(client: Db, file: ValidatedFile, options: StoreOptions) {
  const storageKey = `${options.purpose.toLowerCase().replace(/_/g, "-")}/${randomUUID()}`;
  await putObject(storageKey, file.buffer);
  const record = await client.storedFile.create({
    data: {
      storageKey,
      ownerId: options.ownerId ?? null,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      visibility: options.visibility,
      purpose: options.purpose,
    },
  });
  return { record, discard: () => deleteObject(storageKey) };
}
