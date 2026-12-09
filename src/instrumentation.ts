/** Next.js sunucusu açılırken bir kez çalışır: arka plan işlerini başlatır. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.BACKGROUND_JOBS === "off") return;
  const { startBackgroundJobs } = await import("./server/jobs");
  startBackgroundJobs();
}
