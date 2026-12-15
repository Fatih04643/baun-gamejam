import "server-only";
import { processOutbox } from "./email/worker";
import { expireInvitations } from "./modules/applications/acceptance.service";
import { announceThemes } from "./modules/jam/jam.service";
import { publishScheduledResults } from "./modules/jam/jury.service";
import { purgeExpiredVotes } from "./modules/jam/voting.service";
import { publishDueAnnouncements } from "./modules/notifications/notifications.service";
import { runReminders } from "./modules/notifications/reminders.service";
import { runRetention } from "./retention";

/**
 * Arka plan işleri. Uzun süren işler (e-posta gönderimi) HTTP isteklerini bekletmez (madde 21).
 * Tek süreçte zamanlayıcıyla çalışır; birden fazla örnek olsa bile SKIP LOCKED / koşullu güncellemeler
 * sayesinde aynı iş iki kez yapılmaz.
 */
const globalForJobs = globalThis as unknown as { __jobsStarted?: boolean };

function every(ms: number, name: string, task: () => Promise<unknown>) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // önceki tur bitmeden yenisi başlamaz
    running = true;
    try {
      await task();
    } catch (error) {
      console.error(`[iş:${name}]`, error instanceof Error ? error.message : error);
    } finally {
      running = false;
    }
  }, ms);
  timer.unref?.();
}

export function startBackgroundJobs() {
  if (globalForJobs.__jobsStarted) return;
  globalForJobs.__jobsStarted = true;
  every(10_000, "e-posta", () => processOutbox());
  every(60_000, "davet-süresi", () => expireInvitations());
  every(30_000, "tema-duyurusu", () => announceThemes());
  every(60_000, "sonuç-açıklama", () => publishScheduledResults());
  every(3_600_000, "oy-temizliği", () => purgeExpiredVotes());
  every(30_000, "duyurular", () => publishDueAnnouncements());
  every(15 * 60_000, "hatırlatmalar", () => runReminders());
  every(6 * 3_600_000, "veri-saklama", () => runRetention());
  console.info("[işler] e-posta kuyruğu, davet süresi, tema duyurusu, sonuç açıklama, duyuru, hatırlatma ve veri saklama işleri başlatıldı");
}
