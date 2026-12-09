const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}

export const PHASE_LABELS = {
  APPLICATION: "Başvuru",
  TRAINING: "Eğitim kampı",
  COMPETITION: "Game Jam",
  RESULTS: "Sonuçlar",
} as const;

export const STATUS_LABELS = {
  DRAFT: "Taslak",
  PUBLISHED: "Yayında",
  ARCHIVED: "Arşiv",
} as const;

export const ROLE_LABELS = {
  ORGANIZER: "Organizatör",
  INSTRUCTOR: "Eğitmen",
  ASSISTANT_INSTRUCTOR: "Yardımcı eğitmen",
  JURY: "Jüri",
  PARTICIPANT: "Katılımcı",
} as const;

/** Açık yönlendirme (open redirect) koruması: yalnızca site içi göreli yollar kabul edilir. */
export function safeRedirectPath(value: unknown, fallback = "/panel"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

const gpaFormatter = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "3.4" → "3,40" */
export function formatGpa(value: string | number): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? gpaFormatter.format(n) : String(value);
}
