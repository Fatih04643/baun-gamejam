import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "./env";

/**
 * Dosya içeriği deposu. Şimdilik yerel disk; arayüz sabit tutulduğu için S3 uyumlu bir
 * depoya geçiş yalnızca bu dosyanın değişmesini gerektirir.
 *
 * Anahtarlar her zaman sunucu tarafından üretilir (kullanıcının dosya adı ASLA yol olarak kullanılmaz),
 * ayrıca biçim kontrolüyle dizin dışına çıkma (path traversal) engellenir.
 */
const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;

function resolveKey(key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error("Geçersiz depolama anahtarı");
  const root = path.resolve(getEnv().STORAGE_DIR);
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Geçersiz depolama anahtarı");
  return full;
}

export async function putObject(key: string, data: Buffer): Promise<void> {
  const full = resolveKey(key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data, { flag: "wx" }); // var olan dosyanın üzerine yazılmaz
}

export async function getObject(key: string): Promise<Buffer> {
  return readFile(resolveKey(key));
}

export async function deleteObject(key: string): Promise<void> {
  await rm(resolveKey(key), { force: true });
}
