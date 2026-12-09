export const ATTENDANCE_LABELS = {
  PRESENT: "Katıldı",
  LATE: "Geç katıldı",
  EXCUSED: "Mazeretli",
  ABSENT: "Gelmedi",
} as const;

export const ATTENDANCE_STYLES = {
  PRESENT: "bg-brand/15 text-brand",
  LATE: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  EXCUSED: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  ABSENT: "bg-danger/15 text-danger",
} as const;

export const STAFF_ROLE_LABELS = { INSTRUCTOR: "Eğitmen", ASSISTANT: "Yardımcı eğitmen" } as const;

export const PAYOUT_LABELS = { PENDING: "Ödeme bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi" } as const;

export const MATERIAL_LABELS = { NOTE: "Not", FILE: "Dosya", LINK: "Bağlantı" } as const;

export const inputClass = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";
