import { z } from "zod";
import type { ApplicationFieldType } from "@/generated/prisma/enums";
import { emailField } from "@/lib/validation";
import { normalizeTurkishMobile, parseGithubUsername } from "./applications.rules";

/**
 * Başvuru formu şeması ÇALIŞMA ANINDA etkinliğin alan ayarlarından üretilir (madde 03 ve 20):
 *  - Zorunlu çekirdek alanlar her zaman vardır.
 *  - İsteğe bağlı çekirdek alanlar (GitHub, portfolyo, …) ayara göre gizlenir veya zorunlu yapılır.
 *  - Organizatörün eklediği ek alanlar extraAnswers içine, türüne uygun doğrulamayla alınır.
 */

/** Yalnızca http(s) bağlantılar: "javascript:" gibi şemalarla XSS engellenir. */
const httpUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Geçerli bir http(s) bağlantısı girin.");

const longText = z.string().trim().max(2000, "En fazla 2000 karakter.");

export const OPTIONAL_CORE_FIELDS = ["githubUrl", "portfolioUrl", "experience", "technologies", "motivation"] as const;
type OptionalCoreField = (typeof OPTIONAL_CORE_FIELDS)[number];

const optionalCoreSchemas: Record<OptionalCoreField, z.ZodType<string>> = {
  githubUrl: httpUrl.refine((v) => parseGithubUsername(v) !== null, "https://github.com/kullanici-adi biçiminde olmalı."),
  portfolioUrl: httpUrl,
  experience: longText,
  technologies: longText,
  motivation: longText,
};

const coreSchema = z.object({
  fullName: z.string().trim().min(3, "Ad soyad gerekli.").max(120),
  studentNumber: z.string().trim().regex(/^\d{6,12}$/, "Öğrenci numarası 6–12 haneli olmalı."),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const normalized = normalizeTurkishMobile(v);
      if (!normalized) {
        ctx.addIssue({ code: "custom", message: "Geçerli bir cep telefonu girin (05XX XXX XX XX)." });
        return z.NEVER;
      }
      return normalized;
    }),
  facultyId: z.uuid("Fakülte seçin."),
  departmentId: z.uuid("Bölüm seçin."),
  classYear: z.coerce.number().int().min(1, "Sınıf seçin.").max(6),
  gpa: z
    .string()
    .trim()
    .transform((v) => Number(v.replace(",", ".")))
    .pipe(z.number({ error: "Geçerli bir not ortalaması girin." }).min(0, "0 ile 4 arasında olmalı.").max(4, "0 ile 4 arasında olmalı.")),
  category: z.enum(["PROGRAMMER", "DESIGNER"], { error: "Kategori seçin." }),
});

export interface FieldConfigLike {
  key: string;
  label: string;
  type: ApplicationFieldType;
  isEnabled: boolean;
  isRequired: boolean;
  options: unknown;
}

function extraFieldSchema(config: FieldConfigLike): z.ZodType<unknown> {
  const opts = (config.options ?? {}) as { choices?: string[]; min?: number; max?: number };
  switch (config.type) {
    case "URL":
      return httpUrl;
    case "NUMBER":
      return z.coerce.number().min(opts.min ?? -1e9).max(opts.max ?? 1e9);
    case "SELECT":
      return z.enum((opts.choices?.length ? opts.choices : [""]) as [string, ...string[]]);
    case "MULTISELECT":
      return z.array(z.enum((opts.choices?.length ? opts.choices : [""]) as [string, ...string[]])).max(20);
    case "CHECKBOX":
      return z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
    case "TEXTAREA":
      return longText;
    default:
      return z.string().trim().max(300);
  }
}

/** Boş metni "cevap yok" (undefined) olarak ele alır. */
const emptyToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

/** Doğrulanmış başvuru verisi: çekirdek alanlar tip-güvenli, ek alanlar extra içinde. */
export type ApplicationInput = z.output<typeof coreSchema> &
  Partial<Record<OptionalCoreField, string>> & { extra: Record<string, unknown> };

export function buildApplicationSchema(configs: readonly FieldConfigLike[]): z.ZodType<ApplicationInput> {
  const byKey = new Map(configs.map((c) => [c.key, c]));

  const optionalShape: Record<string, z.ZodType<unknown>> = {};
  for (const key of OPTIONAL_CORE_FIELDS) {
    const config = byKey.get(key);
    if (config && !config.isEnabled) {
      optionalShape[key] = z.any().transform(() => undefined); // devre dışı alan yok sayılır
      continue;
    }
    const base = optionalCoreSchemas[key];
    optionalShape[key] = config?.isRequired
      ? z.preprocess(emptyToUndefined, base.refine(Boolean, "Bu alan zorunlu."))
      : z.preprocess(emptyToUndefined, base.optional());
  }

  const extraShape: Record<string, z.ZodType<unknown>> = {};
  for (const config of configs) {
    if (!config.isEnabled || (OPTIONAL_CORE_FIELDS as readonly string[]).includes(config.key)) continue;
    const base = extraFieldSchema(config);
    extraShape[config.key] = config.isRequired
      ? z.preprocess(emptyToUndefined, base)
      : z.preprocess(emptyToUndefined, base.optional());
  }

  // Alanlar çalışma anında belirlendiği için TypeScript çıktıyı çıkaramaz; doğrulama yine eksiksiz yapılır.
  return coreSchema
    .extend(optionalShape)
    .extend({ extra: z.object(extraShape).prefault({}) }) as unknown as z.ZodType<ApplicationInput>;
}

export const verificationRequestSchema = z.object({
  email: emailField(),
});
