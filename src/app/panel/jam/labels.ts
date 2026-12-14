export const TASK_LABELS = { TODO: "Yapılacak", IN_PROGRESS: "Sürüyor", DONE: "Bitti" } as const;
export const SUPPORT_LABELS = { OPEN: "Açık", IN_PROGRESS: "İlgileniliyor", RESOLVED: "Çözüldü" } as const;
export const SUPPORT_STYLES = {
  OPEN: "bg-danger/15 text-danger",
  IN_PROGRESS: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  RESOLVED: "bg-brand/15 text-brand",
} as const;
export const CATEGORY_LABELS = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" } as const;
export const CHANGE_LABELS = { ADDED: "Eklendi", REMOVED: "Takımdan çıkarıldı", MOVED: "Taşındı", LEFT: "Etkinlikten ayrıldı" } as const;
export const FORMATION_LABELS = { PREVIEW: "Ön izleme", APPLIED: "Uygulandı", DISCARDED: "Vazgeçildi", SUPERSEDED: "Yerine yenisi geldi" } as const;
export const AWARD_KIND_LABELS = { OVERALL: "Genel sıralama", CRITERION: "Kriter ödülü", PUBLIC_FAVORITE: "Halkın favorisi" } as const;
export const JAM_STATE_LABELS = { UPCOMING: "Başlamadı", RUNNING: "Devam ediyor", ENDED: "Teslim süresi bitti" } as const;
export const inputClass = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";
export const cardClass = "rounded-xl border border-border bg-surface p-4";
