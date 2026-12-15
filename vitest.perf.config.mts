import { defineConfig, mergeConfig } from "vitest/config";
import integration from "./vitest.integration.config.mts";

/** Ölçümlü eşzamanlılık/performans testleri: entegrasyon ortamıyla aynı (gerçek PostgreSQL, gamejam_test). */
const config = mergeConfig(integration, defineConfig({ test: { testTimeout: 300_000 } }));
// mergeConfig dizileri birleştirir; yalnızca performans dosyaları çalışsın.
config.test!.include = ["tests/perf/**/*.perf.ts"];
export default config;
