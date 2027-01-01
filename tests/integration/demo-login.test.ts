import { beforeEach, describe, expect, it } from "vitest";
import { demoLogin } from "@/server/modules/auth/demo-login";
import { createUserActor, db, resetDb } from "./helpers";

describe("demo girişi", () => {
  beforeEach(resetDb);

  it("DEMO_LOGIN açılmadıkça reddedilir ve oturum oluşmaz", async () => {
    await createUserActor([]);
    await expect(demoLogin("organizator", { ipAddress: "10.0.0.1" })).rejects.toThrow("Demo girişi kapalı.");
    expect(await db.session.count()).toBe(0);
  });
});
