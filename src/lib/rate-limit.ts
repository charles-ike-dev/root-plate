import { and, asc, count, eq, gt, lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { limited } from "@/db/limited";
import { rateLimitHits } from "@/db/schema";

/**
 * Rate limits, so a public URL can't run up the API bill (ROO-23 · 14.3). They are
 * counted in the database (`rate_limit_hits`), so they hold across restarts and across
 * every server instance. Three kinds:
 * - per visitor and route, per hour (`<route>:<visitor>`);
 * - wrong admin keys per address, per hour (`admin-fail:<address>`);
 * - the app-wide daily AI budget (`ai-daily`).
 *
 * If the database can't be reached, the same limits are counted in this server's memory
 * instead (for MEMORY_ONLY_MS before the database is tried again), so the AI budget is
 * still guarded. In memory, each kind keeps at most MAX_KEYS keys, the visitors' oldest
 * dropped first; the daily budget is never dropped.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Per visitor, per hour. Override in .env.local. */
export const LIMITS = {
  describe: num(process.env.RATE_LIMIT_DESCRIBE_PER_HOUR, 30),
  analyze: num(process.env.RATE_LIMIT_ANALYZE_PER_HOUR, 20),
  corrections: num(process.env.RATE_LIMIT_CORRECTIONS_PER_HOUR, 20),
};

/** All Claude calls from all visitors in 24 hours. */
const DAILY_AI_LIMIT = num(process.env.DAILY_AI_CALL_LIMIT, 500);

/** Wrong admin keys allowed per address per hour before admin access is refused. */
export const ADMIN_FAILURES_PER_HOUR = 10;

/**
 * The count for a request with no address. `next start` fills x-forwarded-for from the
 * connection when it's missing, so only a request that sent an empty one lands here.
 */
const UNKNOWN = "unknown-address";

export function clientId(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || UNKNOWN;
}

type Result = { ok: boolean; retryAfter: number };

// --- in the database ------------------------------------------------------------------

/**
 * Counts the hits of `key` in the window and, when it's under `limit` (and `record`),
 * adds this one. One key at a time (an advisory lock), so two requests at once can't
 * both take the last place. `retryAfter` is when the oldest hit leaves the window.
 */
function dbTake(key: string, limit: number, windowMs: number, record: boolean): Promise<Result> {
  const now = new Date(); // the app's clock, as everything else here
  const since = new Date(now.getTime() - windowMs);
  return limited(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`rate:${key}`}))`);
    const inWindow = and(eq(rateLimitHits.key, key), gt(rateLimitHits.at, since));
    const [{ hits }] = await tx.select({ hits: count() }).from(rateLimitHits).where(inWindow);
    if (hits < limit) {
      if (record) await tx.insert(rateLimitHits).values({ key, at: now });
      return { ok: true, retryAfter: 0 };
    }
    const [oldest] = await tx
      .select({ at: rateLimitHits.at })
      .from(rateLimitHits)
      .where(inWindow)
      .orderBy(asc(rateLimitHits.at))
      .limit(1);
    return {
      ok: false,
      retryAfter: Math.ceil((oldest.at.getTime() + windowMs - now.getTime()) / 1000),
    };
  });
}

let lastPrune = 0;

/** Deletes hits older than a day (no limit looks further back), at most once an hour. */
function pruneSoon() {
  if (Date.now() - lastPrune < HOUR) return;
  lastPrune = Date.now();
  const before = new Date(Date.now() - DAY);
  limited((tx) => tx.delete(rateLimitHits).where(lt(rateLimitHits.at, before))).catch(() => {
    lastPrune = 0; // tried again next time
  });
}

// --- in memory, when the database can't be reached ------------------------------------

type Counts = Map<string, number[]>;
const visitors: Counts = new Map();
const adminFails: Counts = new Map();
const dailyAi: Counts = new Map();

/** Most keys each capped count keeps in memory. */
const MAX_KEYS = 10_000;

/** After a database error, memory alone is used this long before trying it again. */
const MEMORY_ONLY_MS = 30_000;
let memoryUntil = 0;
let warned = false;

function memoryTake(
  counts: Counts,
  key: string,
  limit: number,
  windowMs: number,
  record: boolean,
): Result {
  const now = Date.now();
  const recent = (counts.get(key) ?? []).filter((t) => now - t < windowMs);
  const ok = recent.length < limit;
  if (ok && record) recent.push(now);
  // Delete then set: the key moves to the end, so the Map's order is least recently
  // used first, and the cap below drops what hasn't been seen for longest.
  counts.delete(key);
  counts.set(key, recent);
  if (counts !== dailyAi && counts.size > MAX_KEYS) {
    // Counts whose hits are all over an hour old first (every capped limit is hourly),
    // then the least recently used, down to 90% of the cap, so the next new addresses
    // don't each pay for another full sweep.
    for (const [k, v] of counts) if (!v.some((t) => now - t < HOUR)) counts.delete(k);
    for (const k of counts.keys()) {
      if (counts.size <= MAX_KEYS * 0.9) break;
      counts.delete(k);
    }
  }
  return ok
    ? { ok, retryAfter: 0 }
    : { ok, retryAfter: Math.ceil((recent[0] + windowMs - now) / 1000) };
}

/** Counts in the database, or in memory while it can't be reached. */
async function take(
  counts: Counts,
  key: string,
  limit: number,
  windowMs: number,
  record = true,
): Promise<Result> {
  if (Date.now() >= memoryUntil) {
    try {
      const result = await dbTake(key, limit, windowMs, record);
      pruneSoon();
      return result;
    } catch (err) {
      memoryUntil = Date.now() + MEMORY_ONLY_MS;
      if (!warned) {
        warned = true;
        console.error("[rate-limit] Database unavailable; counting in memory for now.", err);
      }
    }
  }
  return memoryTake(counts, key, limit, windowMs, record);
}

// --- answers ---------------------------------------------------------------------------

/**
 * A 429 with the wait in seconds (Retry-After) and the time the limit lifts (`retryAt`),
 * so a screen can say "Ready again at 6:02 pm".
 */
function tooMany(message: string, retryAfter: number) {
  const retryAt = new Date(Date.now() + retryAfter * 1000).toISOString();
  return NextResponse.json(
    { error: message, retryAt },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

function adminLocked(retryAfter: number) {
  // The right key still works at once, so the message doesn't tell the admin to wait.
  return tooMany(
    "Too many wrong admin keys from this address. Check the key and try again.",
    retryAfter,
  );
}

/** A 429 when this address has had ADMIN_FAILURES_PER_HOUR wrong keys in the last hour. */
export async function adminLockout(req: Request): Promise<NextResponse | null> {
  const id = clientId(req);
  const result = await take(adminFails, `admin-fail:${id}`, ADMIN_FAILURES_PER_HOUR, HOUR, false);
  return result.ok ? null : adminLocked(result.retryAfter);
}

/** Records a wrong admin key (after the hour's allowance, adminLockout refuses). */
export async function recordAdminFailure(req: Request): Promise<void> {
  await take(adminFails, `admin-fail:${clientId(req)}`, ADMIN_FAILURES_PER_HOUR, HOUR);
}

/**
 * Returns a 429 response when the visitor (or the whole app, for AI calls) is over
 * its limit, or null when the request may go ahead. `account` counts a signed-in person
 * by their account instead of their address (sign-in, ROO-65, passes it).
 */
export async function rateLimit(
  req: Request,
  route: keyof typeof LIMITS,
  account?: string,
): Promise<NextResponse | null> {
  const who = account ? `account:${account}` : clientId(req);
  const visitor = await take(visitors, `${route}:${who}`, LIMITS[route], HOUR);
  if (!visitor.ok) {
    const minutes = Math.max(1, Math.ceil(visitor.retryAfter / 60));
    return tooMany(
      `You've reached the limit for now. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      visitor.retryAfter,
    );
  }
  if (route !== "corrections") {
    const daily = await take(dailyAi, "ai-daily", DAILY_AI_LIMIT, DAY);
    if (!daily.ok) {
      return tooMany("The app is very busy today. Please try again tomorrow.", daily.retryAfter);
    }
  }
  return null;
}
