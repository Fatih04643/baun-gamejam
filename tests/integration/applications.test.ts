import { beforeEach, describe, expect, it } from "vitest";
import { requestEmailVerification, verifyApplicantEmail, getApplicationPageData } from "@/server/modules/applications/applicant.service";
import { getTranscriptForDownload, scoreApplication, updateCriteria, recomputeScores } from "@/server/modules/applications/evaluation.service";
import { getGithubSummary, setGithubFetch } from "@/server/integrations/github";
import { getApplicationDetail } from "@/server/modules/applications/evaluation.service";
import { apply, createEventFixture, createUserActor, db, pdfFile, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

describe("Kabul testi 01 — mükerrer başvuru", () => {
  it("aynı öğrenci numarasıyla ikinci başvuru farklı e-postayla bile reddedilir", async () => {
    const f = await createEventFixture();
    await apply(f, { studentNumber: "202100001" });
    await expect(apply(f, { studentNumber: "202100001" })).rejects.toMatchObject({
      code: "VALIDATION",
      message: expect.stringMatching(/zaten başvuru/),
    });
    expect(await db.application.count({ where: { eventId: f.eventId } })).toBe(1);
    // Reddedilen denemenin transkript dosyası kayıt olarak kalmaz.
    expect(await db.storedFile.count()).toBe(1);
  });

  it("aynı e-postayla tekrar gönderim yeni kayıt açmaz, mevcut başvuruyu günceller", async () => {
    const f = await createEventFixture();
    const first = await apply(f, { email: "tekrar@ogr.balikesir.edu.tr" });
    const second = await apply(f, { email: "tekrar@ogr.balikesir.edu.tr", studentNumber: "202100099" });
    expect(second.id).toBe(first.id);
    expect(second.created).toBe(false);
    expect(await db.application.count()).toBe(1);
  });
});

describe("Kabul testi 03 — önceki dönem reddi", () => {
  it("önceki etkinlikte reddedilen öğrenci işaretlenir ve bonus puan alır", async () => {
    const old = await createEventFixture();
    const previous = await apply(old, { studentNumber: "202100555" });
    await db.application.update({ where: { id: previous.id }, data: { status: "REJECTED" } });

    const f = await createEventFixture();
    const current = await apply(f, { studentNumber: "202100555", classYear: 4 });
    const other = await apply(f, { studentNumber: "202100556", classYear: 4 });
    const app = await db.application.findUniqueOrThrow({ where: { id: current.id } });
    expect(app.previouslyRejectedCount).toBe(1);

    const [exp, mot] = f.criteria;
    for (const id of [current.id, other.id]) {
      await scoreApplication(f.organizer, f.eventId, id, { scores: { [exp!.id]: 5, [mot!.id]: 5 } });
    }
    await recomputeScores(f.organizer, f.eventId);
    const [a, b] = await Promise.all([
      db.application.findUniqueOrThrow({ where: { id: current.id } }),
      db.application.findUniqueOrThrow({ where: { id: other.id } }),
    ]);
    expect(Number(a.computedScore)).toBe(Number(b.computedScore) + 3);
  });
});

describe("E-posta doğrulama", () => {
  it("üniversite dışı adres reddedilir; doğrulama bağlantısı tek kullanımlıktır", async () => {
    const f = await createEventFixture();
    await expect(requestEmailVerification(f.slug, { email: "x@gmail.com" }, "1.1.1.1")).rejects.toMatchObject({ code: "VALIDATION" });

    await requestEmailVerification(f.slug, { email: "Ogrenci@OGR.balikesir.edu.tr " }, "1.1.1.1");
    const mail = await db.emailOutbox.findFirstOrThrow({ where: { toEmail: "ogrenci@ogr.balikesir.edu.tr" } });
    const token = decodeURIComponent(/token=([^\s]+)/.exec(mail.bodyText)![1]!);

    const { accessToken, eventSlug } = await verifyApplicantEmail(token);
    expect(eventSlug).toBe(f.slug);
    await expect(verifyApplicantEmail(token)).rejects.toMatchObject({ code: "VALIDATION" });

    const page = await getApplicationPageData(f.slug, accessToken);
    expect(page.context?.email).toBe("ogrenci@ogr.balikesir.edu.tr");
  });

  it("başka etkinlik için verilmiş erişim token'ı bu etkinlikte geçersizdir", async () => {
    const a = await createEventFixture();
    const b = await createEventFixture();
    const { access } = await apply(a);
    const page = await getApplicationPageData(b.slug, access);
    expect(page.context).toBeNull();
  });
});

describe("Kabul testi 06/07 — transkript erişimi (IDOR)", () => {
  it("yalnızca ilgili etkinliğin organizatörü indirebilir; diğerleri 404 alır", async () => {
    const f = await createEventFixture();
    const other = await createEventFixture();
    const { id } = await apply(f);
    const app = await db.application.findUniqueOrThrow({ where: { id } });

    const file = await getTranscriptForDownload(f.organizer, app.transcriptFileId);
    expect(file.buffer.subarray(0, 5).toString()).toBe("%PDF-");

    // Başka etkinliğin organizatörü, katılımcı ve jüri: varlığı bile açığa çıkmaz.
    await expect(getTranscriptForDownload(other.organizer, app.transcriptFileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const jury = await createUserActor([{ eventId: f.eventId, role: "JURY", isActive: true }]);
    await expect(getTranscriptForDownload(jury, app.transcriptFileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getTranscriptForDownload(f.organizer, "../../etc/passwd")).rejects.toMatchObject({ code: "NOT_FOUND" });

    const audit = await db.auditLog.count({ where: { action: "application.transcriptViewed", entityId: id } });
    expect(audit).toBe(1);
  });

  it("başka etkinliğin başvurusu, URL'deki eventId değiştirilerek görüntülenemez", async () => {
    const f = await createEventFixture();
    const other = await createEventFixture();
    const { id } = await apply(f);
    await expect(getApplicationDetail(other.organizer, other.eventId, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getApplicationDetail(other.organizer, f.eventId, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Kabul testi 19 — zararlı dosya", () => {
  it("JavaScript içeren PDF ile başvuru kaydedilmez ve diske dosya yazılmaz", async () => {
    const f = await createEventFixture();
    await expect(apply(f, { transcript: pdfFile("<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>") })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    expect(await db.application.count()).toBe(0);
    expect(await db.storedFile.count()).toBe(0);
  });
});

describe("Değerlendirme kuralları", () => {
  it("hatalı ağırlıklar reddedilir, puan aralık dışında kaydedilmez", async () => {
    const f = await createEventFixture();
    await expect(
      updateCriteria(f.organizer, f.eventId, {
        criteria: [
          { key: "deneyim", name: "Deneyim", weight: 70, minScore: 0, maxScore: 10 },
          { key: "motivasyon", name: "Motivasyon", weight: 20, minScore: 0, maxScore: 10 },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION", message: expect.stringMatching(/100/) });

    const { id } = await apply(f);
    await expect(scoreApplication(f.organizer, f.eventId, id, { scores: { [f.criteria[0]!.id]: 11 } })).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("değerlendirici yalnızca kendi puanını yazar; iki organizatörün puanı ortalanır", async () => {
    const f = await createEventFixture();
    const second = await createUserActor([{ eventId: f.eventId, role: "ORGANIZER", isActive: true }]);
    const { id } = await apply(f);
    const [exp, mot] = f.criteria;
    await scoreApplication(f.organizer, f.eventId, id, { scores: { [exp!.id]: 10, [mot!.id]: 10 } });
    await scoreApplication(second, f.eventId, id, { scores: { [exp!.id]: 0, [mot!.id]: 0 } });
    expect(await db.applicationScore.count({ where: { applicationId: id } })).toBe(4);

    await recomputeScores(f.organizer, f.eventId);
    const app = await db.application.findUniqueOrThrow({ where: { id } });
    expect(Number(app.computedScore)).toBe(55); // (100 + 0) / 2 + 5 (2. sınıf önceliği)
  });
});

describe("Kabul testi 21 — GitHub kesintisi", () => {
  it("GitHub erişilemezken hata fırlatmaz, inceleme devam eder", async () => {
    setGithubFetch(async () => {
      throw new Error("ECONNRESET");
    });
    try {
      expect(await getGithubSummary("octocat")).toEqual({ ok: false, reason: "unavailable" });

      const f = await createEventFixture();
      const { id } = await apply(f);
      await db.application.update({ where: { id }, data: { githubUrl: "https://github.com/octocat" } });
      const detail = await getApplicationDetail(f.organizer, f.eventId, id);
      expect(detail.github).toEqual({ ok: false, reason: "unavailable" });
    } finally {
      setGithubFetch(null);
    }
  });
});
