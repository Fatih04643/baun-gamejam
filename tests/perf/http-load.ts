/**
 * HTTP yük testi: çalışan bir ÜRETİM sunucusuna (next start) karşı herkese açık sayfa ve API'leri
 * sabit eşzamanlılıkla belirli süre boyunca çağırır; gecikme yüzdeliklerini ve hata oranını ölçer.
 *
 *   BASE_URL=http://localhost:3100 CONCURRENCY=20 DURATION_S=20 npx tsx tests/perf/http-load.ts
 *
 * Sonuç docs/test-raporlari/performans-http.json dosyasına yazılır. Yalnızca GET isteği atar; canlı
 * ortama karşı çalıştırırken hız sınırı ve barındırma koşulları göz önünde bulundurulmalıdır.
 */
import { saveReport, summarize, type Summary } from "./stats";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 20);
const DURATION_S = Number(process.env.DURATION_S ?? 20);

const TARGETS = [
  "/",
  "/arsiv",
  "/arsiv?yil=2024",
  "/etkinlik/baun-game-jam-2024",
  "/etkinlik/baun-game-jam-2027-bahar",
  "/etkinlik/baun-game-jam-2024/oyunlar",
  "/etkinlik/baun-game-jam-2024/galeri",
  "/api/duvar/baun-game-jam-2024",
  "/api/health",
];

async function main() {
  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  if (!health?.ok) throw new Error(`${BASE_URL} erişilemiyor. Önce üretim sunucusunu başlatın.`);

  // Isınma: derleme önbelleği ve bağlantı havuzu.
  for (const t of TARGETS) await fetch(BASE_URL + t).then((r) => r.arrayBuffer());

  const perTarget = new Map<string, { durations: number[]; errors: number }>(TARGETS.map((t) => [t, { durations: [], errors: 0 }]));
  const all: number[] = [];
  let errors = 0;
  let i = 0;
  const deadline = Date.now() + DURATION_S * 1000;
  const started = performance.now();

  async function worker() {
    while (Date.now() < deadline) {
      const target = TARGETS[i++ % TARGETS.length]!;
      const bucket = perTarget.get(target)!;
      const t0 = performance.now();
      try {
        const res = await fetch(BASE_URL + target, { headers: { "accept-encoding": "gzip" } });
        await res.arrayBuffer();
        if (res.status >= 400) throw new Error(String(res.status));
      } catch {
        errors++;
        bucket.errors++;
      }
      const d = performance.now() - t0;
      all.push(d);
      bucket.durations.push(d);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const totalMs = performance.now() - started;

  const overall = summarize(all, errors, totalMs);
  const targets = Object.fromEntries([...perTarget].map(([t, b]) => [t, summarize(b.durations, b.errors, totalMs)]));
  await saveReport("performans-http", { config: { baseUrl: BASE_URL, concurrency: CONCURRENCY, durationS: DURATION_S }, overall, targets });

  const rows: [string, Summary][] = [["TOPLAM", overall], ...Object.entries(targets)];
  console.table(Object.fromEntries(rows.map(([k, v]) => [k, { istek: v.count, hata: v.errors, "rps": v.throughputPerSec, "p50 ms": v.p50Ms, "p95 ms": v.p95Ms, "p99 ms": v.p99Ms }])));
  if (overall.errors > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
