import type { EventStatus } from "@/generated/prisma/enums";

/**
 * Etkinlik durum makinesi (saf fonksiyonlar — birim testlerle doğrulanır).
 *
 *   DRAFT ──yayınla──▶ PUBLISHED ──arşivle──▶ ARCHIVED (son durum, salt okunur)
 *     ▲                    │
 *     └──yayından kaldır───┘  (yalnızca hiç başvuru yoksa)
 */
const TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  DRAFT: ["PUBLISHED"],
  PUBLISHED: ["DRAFT", "ARCHIVED"],
  ARCHIVED: [],
};

export interface TransitionContext {
  applicationCount: number;
  hasApplicationPhase: boolean;
  totalSeats: number;
}

/** Geçiş geçersizse kullanıcıya gösterilecek nedeni, geçerliyse null döner. */
export function checkStatusTransition(
  from: EventStatus,
  to: EventStatus,
  ctx: TransitionContext,
): string | null {
  if (from === to) return "Etkinlik zaten bu durumda.";
  if (!TRANSITIONS[from].includes(to)) {
    return from === "ARCHIVED"
      ? "Arşivlenmiş etkinliklerin durumu değiştirilemez."
      : "Bu durum geçişine izin verilmiyor.";
  }
  if (to === "PUBLISHED") {
    if (!ctx.hasApplicationPhase) return "Yayınlamadan önce başvuru tarihlerini belirleyin.";
    if (ctx.totalSeats <= 0) return "Yayınlamadan önce kontenjan belirleyin.";
  }
  if (from === "PUBLISHED" && to === "DRAFT" && ctx.applicationCount > 0) {
    return "Başvuru alınmış bir etkinlik taslağa geri alınamaz.";
  }
  return null;
}

/** Arşivlenmiş etkinliklerin kayıtları değiştirilemez (geçmiş verinin bütünlüğü). */
export function isReadOnly(status: EventStatus): boolean {
  return status === "ARCHIVED";
}
