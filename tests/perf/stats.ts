import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Summary {
  count: number;
  errors: number;
  totalMs: number;
  throughputPerSec: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

const round = (n: number) => Math.round(n * 10) / 10;

export function summarize(durations: number[], errors: number, totalMs: number): Summary {
  const sorted = [...durations].sort((a, b) => a - b);
  const pct = (p: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]! : 0;
  return {
    count: durations.length,
    errors,
    totalMs: round(totalMs),
    throughputPerSec: round((durations.length / totalMs) * 1000),
    minMs: round(sorted[0] ?? 0),
    p50Ms: round(pct(50)),
    p95Ms: round(pct(95)),
    p99Ms: round(pct(99)),
    maxMs: round(sorted.at(-1) ?? 0),
  };
}

/** Ölçüm sonucunu tekrarlanabilir rapor olarak docs/test-raporlari altına yazar. */
export async function saveReport(name: string, data: unknown) {
  const dir = path.resolve("docs/test-raporlari");
  await mkdir(dir, { recursive: true });
  const meta = { generatedAt: new Date().toISOString(), node: process.version, platform: `${process.platform}-${process.arch}` };
  await writeFile(path.join(dir, `${name}.json`), JSON.stringify({ meta, ...(data as object) }, null, 2) + "\n");
}

/** Her görevi aynı anda başlatır ve tek tek süresini ölçer. */
export async function burst<T>(tasks: (() => Promise<T>)[]) {
  const durations: number[] = [];
  const started = performance.now();
  const results = await Promise.allSettled(
    tasks.map(async (task) => {
      const t0 = performance.now();
      try {
        return await task();
      } finally {
        durations.push(performance.now() - t0);
      }
    }),
  );
  const totalMs = performance.now() - started;
  const errors = results.filter((r) => r.status === "rejected").length;
  return { results, summary: summarize(durations, errors, totalMs) };
}
