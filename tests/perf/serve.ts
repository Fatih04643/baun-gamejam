/**
 * Yük testi için yerel üretim sunucusu: E2E veritabanını hazırlar ve `next start` çalıştırır.
 * Önce `npx next build` yapılmış olmalıdır.  Kullanım: npx tsx tests/perf/serve.ts
 */
import { execSync, spawn } from "node:child_process";
import { E2E_ENV, E2E_PORT } from "../e2e/env";

execSync("npx tsx tests/e2e/prepare.ts", { stdio: "inherit" });
const child = spawn("npx", ["next", "start", "-p", String(E2E_PORT)], { stdio: "inherit", shell: true, env: { ...process.env, ...E2E_ENV } });
process.on("SIGINT", () => child.kill("SIGINT"));
child.on("exit", (code) => process.exit(code ?? 0));
