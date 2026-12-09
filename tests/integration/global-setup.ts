import { execSync } from "node:child_process";

/** Test veritabanını güncel şemaya getirir (veri her testte ayrıca temizlenir). */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://gamejam:gamejam_dev_pw@127.0.0.1:5432/gamejam_test";
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
