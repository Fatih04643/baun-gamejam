import { formatDate, PHASE_LABELS } from "./format";

type PhaseType = keyof typeof PHASE_LABELS;

export interface StagePhase {
  type: PhaseType;
  startsAt: Date;
  endsAt: Date;
}

export interface EventStage {
  /** Kısa durum etiketi (kart rozeti). */
  badge: string;
  /** Rozetin vurgulanıp vurgulanmayacağı (şu an süren veya başvurusu açık aşama). */
  active: boolean;
  /** Süren aşama: "Eğitim kampı: 25 Kasım – 20 Aralık 2026". */
  current: string | null;
  /** Sıradaki aşama: "Sırada: Game Jam, 26 – 28 Aralık 2026". */
  next: string | null;
}

const ONGOING: Record<PhaseType, string> = {
  APPLICATION: "Başvurular açık",
  TRAINING: "Eğitim kampı sürüyor",
  COMPETITION: "Game Jam sürüyor",
  RESULTS: "Sonuçlar açıklandı",
};

function range(p: StagePhase) {
  const start = formatDate(p.startsAt);
  const end = formatDate(p.endsAt);
  return start === end ? start : `${start} – ${end}`;
}

/**
 * Etkinliğin verilen andaki aşamasını takvimden hesaplar. Organizatörün yazdığı açıklama metni zamanla
 * eskiyebilir; ana sayfadaki durum bilgisi her zaman bu fonksiyondan gelir.
 */
export function describeEventStage(status: "DRAFT" | "PUBLISHED" | "ARCHIVED", phases: StagePhase[], now = new Date()): EventStage {
  const sorted = [...phases].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (status === "ARCHIVED") return { badge: "Tamamlandı", active: false, current: null, next: null };
  if (sorted.length === 0) return { badge: "Takvim yakında", active: false, current: null, next: null };

  const t = now.getTime();
  const current = sorted.find((p) => p.startsAt.getTime() <= t && t <= p.endsAt.getTime());
  const upcoming = sorted.find((p) => p.startsAt.getTime() > t);
  const next = upcoming ? `Sırada: ${PHASE_LABELS[upcoming.type]}, ${range(upcoming)}` : null;

  if (current) {
    return { badge: ONGOING[current.type], active: true, current: `${PHASE_LABELS[current.type]}: ${range(current)}`, next };
  }
  if (!upcoming) return { badge: "Tamamlandı", active: false, current: null, next: null };
  if (upcoming === sorted[0]) return { badge: "Yakında", active: false, current: null, next };
  return { badge: `Sırada: ${PHASE_LABELS[upcoming.type]}`, active: false, current: null, next };
}
