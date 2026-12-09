import type { ApplicationFieldType } from "@/generated/prisma/enums";

/**
 * Yeni etkinlik oluşturulurken eklenen varsayılan yapılandırma. Bunlar yalnızca başlangıç değerleridir;
 * organizatör yönetim panelinden değiştirebilir (yapılandırma ilkesi, madde 20).
 */

export const DEFAULT_FIELD_CONFIGS: ReadonlyArray<{
  key: string;
  label: string;
  type: ApplicationFieldType;
  isRequired: boolean;
  order: number;
}> = [
  { key: "githubUrl", label: "GitHub profili", type: "URL", isRequired: false, order: 1 },
  { key: "portfolioUrl", label: "Portfolyo bağlantısı", type: "URL", isRequired: false, order: 2 },
  { key: "experience", label: "Önceki oyun geliştirme deneyimi", type: "TEXTAREA", isRequired: false, order: 3 },
  { key: "technologies", label: "Bildiğiniz teknolojiler / araçlar", type: "TEXTAREA", isRequired: false, order: 4 },
  { key: "motivation", label: "Katılım motivasyonu", type: "TEXTAREA", isRequired: false, order: 5 },
];

export const DEFAULT_CRITERIA: ReadonlyArray<{
  key: string;
  name: string;
  weight: number;
  minScore: number;
  maxScore: number;
  order: number;
}> = [
  { key: "gpa", name: "Akademik başarı (transkript)", weight: 20, minScore: 0, maxScore: 10, order: 1 },
  { key: "experience", name: "Oyun geliştirme deneyimi", weight: 30, minScore: 0, maxScore: 10, order: 2 },
  { key: "portfolio", name: "GitHub / portfolyo", weight: 30, minScore: 0, maxScore: 10, order: 3 },
  { key: "motivation", name: "Motivasyon", weight: 20, minScore: 0, maxScore: 10, order: 4 },
];

export const DEFAULT_THEME = {
  primaryColor: "#0F766E",
  secondaryColor: "#F59E0B",
  backgroundColor: "#0B1120",
  fontFamily: "Inter",
  layout: { sections: ["hero", "countdown", "about", "program", "faq"] },
} as const;
