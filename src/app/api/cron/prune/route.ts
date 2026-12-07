import { NextResponse } from "next/server";
import { pruneUsage } from "@/lib/ai-usage";
import { cronOnly } from "@/lib/cron";
import { pruneOldHits } from "@/lib/rate-limit";

// Each batch's statements are bounded at 5 s (db/limited.ts); a long backlog takes more.
export const maxDuration = 60;
const DEADLINE_MS = 40_000;

/**
 * The hourly prune (ROO-122), called by Vercel Cron (vercel.json) with CRON_SECRET:
 * deletes rate limit hits over a day old and AI cost records over USAGE_KEEP_DAYS. The
 * server's own hourly timer (src/instrumentation.ts) may never fire on a serverless host,
 * which freezes idle instances, so without this a quiet site would keep them too long.
 */
export async function GET(req: Request) {
  const denied = cronOnly(req);
  if (denied) return denied;
  // Stops starting batches well before maxDuration, so the answer (and its log) is ours.
  const until = Date.now() + DEADLINE_MS;
  const [usage, hits] = await Promise.allSettled([pruneUsage(until), pruneOldHits(until)]);
  const failed: string[] = [];
  const more: string[] = [];
  if (usage.status === "fulfilled" && !usage.value) more.push("ai-usage");
  if (hits.status === "fulfilled" && !hits.value) more.push("rate-limit-hits");
  // A backlog (after the job was off a while): the next hour carries on.
  if (more.length) console.warn(`[cron] Old rows are left for the next run: ${more.join(", ")}.`);
  if (usage.status === "rejected") {
    console.error("[cron] Could not delete old AI cost records:", usage.reason);
    failed.push("ai-usage");
  }
  if (hits.status === "rejected") {
    console.error("[cron] Could not delete old rate limit hits:", hits.reason);
    failed.push("rate-limit-hits");
  }
  // A failure is a 500, so it shows in the host's cron log; the next hour tries again.
  return NextResponse.json(
    { ok: !failed.length, failed, more },
    { status: failed.length ? 500 : 200 },
  );
}
