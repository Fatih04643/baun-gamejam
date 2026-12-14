import { randomBytes } from "node:crypto";
import type { CertificateKind } from "@/generated/prisma/enums";

/** Saf kurallar: belge numarası, varsayılan şablonlar ve metin doldurma (birim testli). */

export const CERTIFICATE_KIND_LABELS: Record<CertificateKind, string> = {
  PARTICIPANT: "Katılımcı",
  INSTRUCTOR: "Eğitmen",
  ASSISTANT_INSTRUCTOR: "Yardımcı eğitmen",
  JURY: "Jüri",
  AWARD: "Ödül",
};

export const DEFAULT_CERTIFICATE_TEMPLATES: Record<CertificateKind, { title: string; body: string }> = {
  PARTICIPANT: {
    title: "Katılım Belgesi",
    body: "{ad}, {yil} yılında düzenlenen {etkinlik} kapsamındaki eğitim kampını tamamlamış ve Game Jam yarışmasına katılmıştır.",
  },
  INSTRUCTOR: {
    title: "Teşekkür Belgesi",
    body: "{ad}, {etkinlik} eğitim kampında toplam {saat} saat eğitmen olarak görev almıştır. Katkılarından dolayı teşekkür ederiz.",
  },
  ASSISTANT_INSTRUCTOR: {
    title: "Teşekkür Belgesi",
    body: "{ad}, {etkinlik} eğitim kampında toplam {saat} saat yardımcı eğitmen olarak görev almıştır. Katkılarından dolayı teşekkür ederiz.",
  },
  JURY: {
    title: "Teşekkür Belgesi",
    body: "{ad}, {etkinlik} Game Jam yarışmasında jüri üyesi olarak görev almıştır. Katkılarından dolayı teşekkür ederiz.",
  },
  AWARD: {
    title: "Başarı Belgesi",
    body: "{ad}, {etkinlik} Game Jam yarışmasında \"{oyun}\" oyunuyla {odul} kategorisinde {sira}. olmuştur.",
  },
};

export const CERTIFICATE_PLACEHOLDERS = ["ad", "etkinlik", "yil", "saat", "odul", "sira", "oyun"] as const;
export type CertificateVars = Partial<Record<(typeof CERTIFICATE_PLACEHOLDERS)[number], string>>;

/** {yer_tutucu} değerlerini doldurur; tanımsız yer tutucu boş kalır. */
export function renderCertificateText(template: string, vars: CertificateVars): string {
  return template.replace(/\{([a-z]+)\}/g, (match, key: string) =>
    (CERTIFICATE_PLACEHOLDERS as readonly string[]).includes(key) ? (vars[key as keyof CertificateVars] ?? "") : match,
  );
}

/** Şablonda bilinmeyen yer tutucu var mı? (yazım hatası erken yakalanır) */
export function unknownPlaceholders(template: string): string[] {
  const used = [...template.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]!);
  return [...new Set(used.filter((k) => !(CERTIFICATE_PLACEHOLDERS as readonly string[]).includes(k)))];
}

// Karışabilecek karakterler (0/O, 1/I/L) çıkarılmış alfabe.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/**
 * Tahmin edilemez belge numarası: BGJ-<yıl>-XXXX-XXXX-XXXX (12 karakter ≈ 59 bit rastgelelik).
 * Doğrulama sayfası numarayla açıldığı için sıralı numara kullanılmaz (başkasının belgesi tahmin edilemez).
 */
export function generateCertificateNumber(year: number, random: (n: number) => Buffer = randomBytes): string {
  const bytes = random(12);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `BGJ-${year}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function isCertificateNumber(value: string): boolean {
  return /^BGJ-\d{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/.test(value);
}

export function formatHours(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(".", ",");
}
