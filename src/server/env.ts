import { z } from "zod";

/**
 * Ortam değişkenleri tek noktadan, tip-güvenli şekilde doğrulanır.
 * Eksik/hatalı değer varsa uygulama açılışta anlaşılır bir hatayla durur.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL tanımlı değil"),
  APP_URL: z.url("APP_URL geçerli bir URL olmalı"),
  ALLOWED_EMAIL_DOMAINS: z
    .string()
    .default("ogr.balikesir.edu.tr")
    .transform((value) =>
      value
        .split(",")
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean),
    ),
  /** Yüklenen dosyaların kök dizini (yerel disk). Üretimde kalıcı bir birime bağlanmalı. */
  STORAGE_DIR: z.string().default("./storage"),
  /** smtp://kullanici:sifre@sunucu:587 — tanımlı değilse e-postalar storage/mail altına yazılır (geliştirme). */
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default("BAÜN Game Jam <no-reply@localhost>"),
  /** İsteğe bağlı; GitHub API hız sınırını yükseltir. */
  GITHUB_TOKEN: z.string().optional(),
  /** "off" ise arka plan işleri (e-posta gönderimi, süresi dolan davetler) bu süreçte çalışmaz. */
  BACKGROUND_JOBS: z.enum(["on", "off"]).default("on"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      // Değerlerin kendisi loglanmaz, yalnızca hangi değişkenin hatalı olduğu.
      const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new Error(`Geçersiz ortam değişkenleri: ${fields}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export const isProduction = () => getEnv().NODE_ENV === "production";
