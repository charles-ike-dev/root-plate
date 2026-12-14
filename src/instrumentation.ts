/**
 * Runs once when the server starts, before it handles any request (Next.js
 * instrumentation). The Node.js-only checks live in their own module, imported only in
 * that runtime (this file is also built for the Edge runtime).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const {
    checkAdminKey,
    checkDatabase,
    checkPhotoStorage,
    warnOldUsageFiles,
    warnSettings,
    warnUnimportedCorrections,
  } = await import("@/lib/startup-checks");
  checkAdminKey();
  checkDatabase();
  checkPhotoStorage();
  warnUnimportedCorrections();
  warnOldUsageFiles();
  warnSettings();
  // Opens the database now (in development, the embedded one and its migrations), so the
  // first analysis doesn't wait for it. A failure here is tried again on first use.
  const { db } = await import("@/db");
  db().catch((err) => console.error("[db] Could not open the database yet:", err));
  // AI cost records are deleted after USAGE_KEEP_DAYS even on a quiet server: checked
  // hourly, pruned at most daily. One timer per process (register can run again in
  // development), and unref() never keeps the process alive for it. A serverless host
  // freezes idle instances, so it may never fire there: on Vercel, the hourly job
  // /api/cron/prune (vercel.json) does the same.
  const { pruneSoon } = await import("@/lib/ai-usage");
  // Old rate limit hits go the same way, so the table never grows on a quiet server.
  const { pruneSoon: pruneRateLimits } = await import("@/lib/rate-limit");
  // And expired sessions and email links (sign-in, ROO-65).
  const { pruneExpiredSignIns } = await import("@/lib/auth-prune");
  const timers = globalThis as { rootplateUsagePrune?: ReturnType<typeof setInterval> };
  clearInterval(timers.rootplateUsagePrune);
  const prune = () => {
    pruneSoon();
    pruneRateLimits();
    pruneExpiredSignIns().catch((err) =>
      console.error("[auth] Could not delete expired sessions and links.", err),
    );
  };
  prune();
  timers.rootplateUsagePrune = setInterval(prune, 60 * 60 * 1000);
  timers.rootplateUsagePrune.unref();
}
