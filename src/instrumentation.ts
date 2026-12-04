/**
 * Runs once when the server starts, before it handles any request (Next.js
 * instrumentation). The Node.js-only checks live in their own module, imported only in
 * that runtime (this file is also built for the Edge runtime).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkAdminKey } = await import("./lib/startup-checks");
  checkAdminKey();
  // AI cost records are deleted after USAGE_KEEP_DAYS even on a quiet server: checked
  // hourly, pruned at most daily. unref() never keeps the process alive for it.
  const { pruneSoon } = await import("./lib/ai-usage");
  pruneSoon();
  setInterval(pruneSoon, 60 * 60 * 1000).unref();
}
