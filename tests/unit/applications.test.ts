import { describe, expect, it } from "vitest";
import {
  isAllowedUniversityEmail,
  isApplicationOpen,
  normalizeTurkishMobile,
  parseGithubUsername,
} from "@/server/modules/applications/applications.rules";
import { buildApplicationSchema } from "@/server/modules/applications/applications.schemas";

const DOMAINS = ["ogr.balikesir.edu.tr", "balikesir.edu.tr"];

describe("üniversite e-postası", () => {
  it("izin verilen alan adlarını kabul eder", () => {
    expect(isAllowedUniversityEmail("2021001@ogr.balikesir.edu.tr", DOMAINS)).toBe(true);
    expect(isAllowedUniversityEmail("hoca@balikesir.edu.tr", DOMAINS)).toBe(true);
  });
  it("benzer görünen ve alt alan adı hilelerini reddeder", () => {
    expect(isAllowedUniversityEmail("x@ogr.balikesir.edu.tr.evil.com", DOMAINS)).toBe(false);
    expect(isAllowedUniversityEmail("x@evilbalikesir.edu.tr", DOMAINS)).toBe(false);
    expect(isAllowedUniversityEmail("x@gmail.com", DOMAINS)).toBe(false);
    expect(isAllowedUniversityEmail("@balikesir.edu.tr", DOMAINS)).toBe(false);
  });
});

describe("telefon normalizasyonu", () => {
  it.each(["0532 123 45 67", "+90 532 123 45 67", "5321234567", "(0532) 123-45-67"])("%s", (input) => {
    expect(normalizeTurkishMobile(input)).toBe("+905321234567");
  });
  it("sabit hat ve eksik numarayı reddeder", () => {
    expect(normalizeTurkishMobile("0266 123 45 67")).toBeNull();
    expect(normalizeTurkishMobile("0532 123")).toBeNull();
  });
});

describe("GitHub kullanıcı adı", () => {
  it("yalnızca https://github.com adreslerinden çıkarır", () => {
    expect(parseGithubUsername("https://github.com/octocat")).toBe("octocat");
    expect(parseGithubUsername("https://www.github.com/octo-cat/repo")).toBe("octo-cat");
    expect(parseGithubUsername("http://github.com/octocat")).toBeNull();
    expect(parseGithubUsername("https://github.com.evil.com/octocat")).toBeNull();
    expect(parseGithubUsername("javascript:alert(1)")).toBeNull();
    expect(parseGithubUsername(null)).toBeNull();
  });
});

describe("başvuru penceresi", () => {
  const phases = [{ type: "APPLICATION" as const, startsAt: new Date("2026-12-01"), endsAt: new Date("2027-01-15") }];
  it("aşama içinde ve yayında iken açıktır", () => {
    expect(isApplicationOpen({ status: "PUBLISHED", decisionsPublishedAt: null, phases }, new Date("2026-12-09"))).toBe(true);
  });
  it("aşama dışında, taslakta veya sonuçlar açıklandıktan sonra kapalıdır", () => {
    expect(isApplicationOpen({ status: "PUBLISHED", decisionsPublishedAt: null, phases }, new Date("2027-02-01"))).toBe(false);
    expect(isApplicationOpen({ status: "DRAFT", decisionsPublishedAt: null, phases }, new Date("2026-12-09"))).toBe(false);
    expect(isApplicationOpen({ status: "PUBLISHED", decisionsPublishedAt: new Date(), phases }, new Date("2026-12-09"))).toBe(false);
  });
});

describe("dinamik başvuru şeması", () => {
  const base = {
    fullName: "Ayşe Yılmaz",
    studentNumber: "202100123",
    phone: "0532 123 45 67",
    facultyId: "00000000-0000-4000-8000-000000000001",
    departmentId: "00000000-0000-4000-8000-000000000002",
    classYear: "2",
    gpa: "3,25",
    category: "PROGRAMMER",
  };
  const configs = [
    { key: "motivation", label: "Motivasyon", type: "TEXTAREA" as const, isEnabled: true, isRequired: true, options: null },
    { key: "githubUrl", label: "GitHub", type: "URL" as const, isEnabled: true, isRequired: false, options: null },
    { key: "engine", label: "Motor", type: "SELECT" as const, isEnabled: true, isRequired: true, options: { choices: ["Unity", "Godot"] } },
  ];

  it("geçerli girdiyi normalize eder", () => {
    const parsed = buildApplicationSchema(configs).parse({ ...base, motivation: "Oyun yapmayı seviyorum.", githubUrl: "", extra: { engine: "Godot" } });
    expect(parsed.phone).toBe("+905321234567");
    expect(parsed.gpa).toBe(3.25);
    expect(parsed.classYear).toBe(2);
    expect(parsed.extra).toEqual({ engine: "Godot" });
  });

  it("zorunlu yapılandırılmış alanları ve seçenek dışı değerleri reddeder", () => {
    const result = buildApplicationSchema(configs).safeParse({ ...base, motivation: "", extra: { engine: "Unreal" } });
    expect(result.success).toBe(false);
  });

  it("GNO 4'ten büyük olamaz, javascript: URL kabul edilmez", () => {
    expect(buildApplicationSchema(configs).safeParse({ ...base, gpa: "4,5", motivation: "x", extra: { engine: "Unity" } }).success).toBe(false);
    expect(
      buildApplicationSchema(configs).safeParse({ ...base, motivation: "x", githubUrl: "javascript:alert(1)", extra: { engine: "Unity" } }).success,
    ).toBe(false);
  });
});
