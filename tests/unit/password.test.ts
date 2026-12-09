import { describe, expect, it } from "vitest";
import { hashPassword, passwordSchema, verifyPassword } from "@/server/auth/password";
import { generateToken, hashToken } from "@/server/auth/tokens";

describe("parola", () => {
  it("argon2id ile özetlenir ve doğrulanır", async () => {
    const hash = await hashPassword("uzun-bir-parola-cumlesi");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "uzun-bir-parola-cumlesi")).toBe(true);
    expect(await verifyPassword(hash, "yanlis-parola-cumlesi")).toBe(false);
  });

  it("bozuk özet hata fırlatmaz, false döner", async () => {
    expect(await verifyPassword("bozuk", "x")).toBe(false);
  });

  it("12 karakterden kısa parola reddedilir", () => {
    expect(passwordSchema.safeParse("kisa").success).toBe(false);
    expect(passwordSchema.safeParse("yeterince-uzun").success).toBe(true);
  });
});

describe("token", () => {
  it("her seferinde farklı token üretir ve özet deterministiktir", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).toHaveLength(64);
  });
});
