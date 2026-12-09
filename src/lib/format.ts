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

const dateTimeFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});
const timeFormatter = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

export function formatDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

export function formatTime(date: Date): string {
  return timeFormatter.format(date);
}

/**
 * Türkiye 2016'dan beri sabit UTC+3 kullanır (yaz saati yok). `datetime-local` alanının saat dilimsiz değeri
 * sunucunun saat diliminden bağımsız olarak İstanbul saati kabul edilir.
 */
export function fromIstanbulLocal(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return "";
  return `${value}:00+03:00`;
}

/** Date → `datetime-local` alanı için İstanbul saatiyle "YYYY-MM-DDTHH:mm". */
export function toIstanbulLocalInput(date: Date): string {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h} sa ${m} dk` : h ? `${h} sa` : `${m} dk`;
}

const moneyFormatter = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });
export function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}
