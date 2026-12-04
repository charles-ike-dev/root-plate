/**
 * Runs once when the server starts, before it handles any request (Next.js
 * instrumentation). The Node.js-only checks live in their own module, imported only in
 * that runtime (this file is also built for the Edge runtime).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkAdminKey, checkDatabase } = await import("@/lib/startup-checks");
  checkAdminKey();
  checkDatabase();
  // AI cost records are deleted after USAGE_KEEP_DAYS even on a quiet server: checked
  // hourly, pruned at most daily. One timer per process (register can run again in
  // development), and unref() never keeps the process alive for it.
  const { pruneSoon } = await import("@/lib/ai-usage");
  const timers = globalThis as { rootplateUsagePrune?: ReturnType<typeof setInterval> };
  clearInterval(timers.rootplateUsagePrune);
  pruneSoon();
  timers.rootplateUsagePrune = setInterval(pruneSoon, 60 * 60 * 1000);
  timers.rootplateUsagePrune.unref();
}
