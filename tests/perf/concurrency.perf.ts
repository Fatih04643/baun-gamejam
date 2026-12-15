import { afterAll, describe, expect, it } from "vitest";
import { issueToken } from "@/server/auth/one-time-tokens";
import { submitApplication } from "@/server/modules/applications/applicant.service";
import { listApplications } from "@/server/modules/applications/evaluation.service";
import { createEventFixture, db, pdfFile, resetDb, type Fixture } from "../integration/helpers";
import { burst, saveReport, summarize, type Summary } from "./stats";

/**
 * Ölçümlü eşzamanlılık testleri (şartname 25: "eş zamanlı başvuru/teslim ve ölçümlü performans testi").
 * Her senaryo hem DOĞRULUK (mükerrer kayıt yok, kota aşılmıyor) hem SÜRE (p50/p95/p99) ölçer.
 * Sonuçlar docs/test-raporlari/performans-eszamanlilik.json dosyasına yazılır.
 */
const results: Record<string, Summary & { note: string }> = {};
let ipSeq = 0;
const nextIp = () => `10.${Math.floor(ipSeq / 250) % 250}.${ipSeq++ % 250}.1`;

async function applyAs(f: Fixture, i: number, studentNumber = String(200000000 + i)) {
  const email = `perf${i}-${Date.now().toString(36)}@ogr.balikesir.edu.tr`;
  const access = await issueToken(db, { purpose: "APPLICATION_ACCESS", email, eventId: f.eventId, ttlMs: 3_600_000 });
  return () =>
    submitApplication(
      f.slug,
      access,
      { fullName: `Perf Öğrenci ${i}`, studentNumber, phone: "0532 123 45 67", facultyId: f.facultyId, departmentId: f.departmentId, classYear: "2", gpa: "3,10", category: i % 3 ? "PROGRAMMER" : "DESIGNER", extra: {} },
      pdfFile(),
      nextIp(),
    );
}

afterAll(async () => {
  await saveReport("performans-eszamanlilik", { scenarios: results });
});

describe("Eşzamanlı başvuru yükü", () => {
  it("200 farklı öğrenci aynı anda başvurur: hepsi kaydedilir, p95 makul kalır", async () => {
    await resetDb();
    const f = await createEventFixture({ programmerSeats: 20, waitlist: 20 });
    const tasks = await Promise.all(Array.from({ length: 200 }, (_, i) => applyAs(f, i)));
    const { summary } = await burst(tasks);
    results.concurrentApplications200 = { ...summary, note: "200 eşzamanlı başvuru (transkript doğrulama + depolama + transaction + denetim kaydı)" };
    expect(summary.errors).toBe(0);
    expect(await db.application.count({ where: { eventId: f.eventId } })).toBe(200);
    expect(summary.p95Ms).toBeLessThan(15_000);
  });

  it("aynı öğrenci numarasıyla 50 eşzamanlı başvuru: yalnızca biri kaydedilir", async () => {
    await resetDb();
    const f = await createEventFixture();
    const tasks = await Promise.all(Array.from({ length: 50 }, (_, i) => applyAs(f, i, "123456789")));
    const { results: outcomes, summary } = await burst(tasks);
    results.duplicateApplications50 = { ...summary, note: "50 eşzamanlı mükerrer başvuru; 49'u veritabanı benzersiz kısıtıyla reddedilmeli" };
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(await db.application.count({ where: { eventId: f.eventId, studentNumber: "123456789" } })).toBe(1);
  });
});

describe("Sorgu performansı (sayfalama ve sunucu tarafı filtre)", () => {
  it("1000 başvuruda liste, arama ve sıralama sorguları hızlı kalır", async () => {
    await resetDb();
    const f = await createEventFixture();
    // Transkript zorunlu: her başvuru için küçük bir dosya kaydı (disk içeriği bu ölçümde okunmaz).
    const files = await db.storedFile.createManyAndReturn({
      data: Array.from({ length: 1000 }, (_, i) => ({ storageKey: `perf/${i}-${Date.now()}`, originalName: "t.pdf", mimeType: "application/pdf", sizeBytes: 10, sha256: "0".repeat(64), visibility: "PRIVATE" as const, purpose: "TRANSCRIPT" as const })),
      select: { id: true },
    });
    await db.application.createMany({
      data: files.map((file, i) => ({
        eventId: f.eventId,
        email: `bulk${i}@ogr.balikesir.edu.tr`,
        fullName: `Toplu Öğrenci ${i}`,
        studentNumber: String(300000000 + i),
        phone: "+905321234567",
        facultyId: f.facultyId,
        departmentId: f.departmentId,
        classYear: (i % 4) + 1,
        gpa: 2 + (i % 20) / 10,
        category: i % 3 ? ("PROGRAMMER" as const) : ("DESIGNER" as const),
        transcriptFileId: file.id,
      })),
    });
    expect(await db.application.count({ where: { eventId: f.eventId } })).toBe(1000);

    const queries = [
      { sort: "score" },
      { sort: "name", page: "20" },
      { q: "Toplu Öğrenci 99" },
      { category: "DESIGNER", classYear: "3", sort: "gpa" },
      { q: "30000012" },
    ];
    const durations: number[] = [];
    const started = performance.now();
    for (let round = 0; round < 10; round++) {
      for (const q of queries) {
        const t0 = performance.now();
        const page = await listApplications(f.organizer, f.eventId, q);
        durations.push(performance.now() - t0);
        expect(page.items.length).toBeLessThanOrEqual(100);
      }
    }
    const summary = summarize(durations, 0, performance.now() - started);
    results.listApplications1000 = { ...summary, note: "1000 başvuruda sayfalı liste/arama/filtre/sıralama (5 sorgu × 10 tur)" };
    expect(summary.p95Ms).toBeLessThan(500);
  });
});
