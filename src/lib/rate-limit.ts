import { createHash } from "crypto";
import { and, asc, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { isConnectionError, isTimeoutError, limited } from "@/db/limited";
import { rateLimitHits } from "@/db/schema";

/**
 * Rate limits, so a public URL can't run up the API bill (ROO-23 · 14.3). They are
 * counted in the database (`rate_limit_hits`, one row per counted request), so they hold
 * across restarts and across every server instance:
 * - per visitor and route, per hour (`<route>:ip:<hash>` or `<route>:account:<id>`);
 * - wrong admin keys per address, per hour (`admin-fail:ip:<hash>`);
 * - the app-wide daily AI budget (`ai-daily`).
 *
 * The times are each server's own clock (servers are assumed to agree, as hosts keep
 * them in sync).
 *
 * If the database can't be reached, the limits are counted in this server's memory
 * (for MEMORY_ONLY_MS, then the database is tried again). Memory starts empty and is per
 * instance, so there the daily AI budget is a tenth of the real one: an outage can't
 * multiply the spending by the number of instances.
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

/**
 * An address as a key: hashed, so a made-up header of any length is a short, fixed key
 * (a huge one would fail the index), and prefixed, so no header can pass for an account.
 */
const ipKey = (req: Request) =>
  `ip:${createHash("sha256").update(clientId(req)).digest("hex").slice(0, 32)}`;

/** One limit to check: the key, how many hits in how long, and whether to lock the key. */
type Limit = { key: string; limit: number; windowMs: number; counts: Counts; lock: boolean };
/** The first limit that refused, and how long until its oldest hit leaves the window. */
type Refusal = { limit: Limit; retryAfter: number; busy?: true };

// --- in the database ------------------------------------------------------------------

/**
 * How long a request waits for its visitor key's lock. Past it, the request is refused
 * as one of too many at once (never counted in empty memory, which would let a burst
 * through): a burst from one address can't tie up the database's connections either.
 */
const LOCK_WAIT = "1s";

/** The wait a request refused for arriving with too many others at once is told. */
const BUSY_RETRY_SECONDS = 5;

/**
 * Checks every limit in one transaction and, only when all allow it, records a hit in
 * each: a request one limit refuses never uses up a place in another. A visitor's key is
 * locked, so two requests at once can't both take its last place; the app-wide daily
 * budget isn't (every request would queue on it), so a burst can take it a few over.
 */
function dbTake(limits: Limit[]): Promise<Refusal | null> {
  const now = new Date();
  // Never raced against a timer: a raced check could still commit its hit afterwards.
  // Bounded in the database instead (5 s per statement, LOCK_WAIT for a key's lock).
  return limited(async (tx) => {
    await tx.execute(sql`select set_config('lock_timeout', ${LOCK_WAIT}, true)`);
    for (const l of limits) {
      if (l.lock) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`rate:${l.key}`}))`);
    }
    for (const l of limits) {
      const since = new Date(now.getTime() - l.windowMs);
      const inWindow = and(eq(rateLimitHits.key, l.key), gt(rateLimitHits.at, since));
      const [{ hits }] = await tx.select({ hits: count() }).from(rateLimitHits).where(inWindow);
      if (hits < l.limit) continue;
      // A place frees when the count drops below the limit: when the (hits - limit + 1)th
      // oldest hit leaves the window (the oldest, unless a burst took it over).
      const [freeing] = await tx
        .select({ at: rateLimitHits.at })
        .from(rateLimitHits)
        .where(inWindow)
        .orderBy(asc(rateLimitHits.at))
        .offset(hits - l.limit)
        .limit(1);
      const retryAfter = Math.ceil((freeing.at.getTime() + l.windowMs - now.getTime()) / 1000);
      return { limit: l, retryAfter };
    }
    await tx.insert(rateLimitHits).values(limits.map((l) => ({ key: l.key, at: now })));
    return null;
  });
}

let lastPrune = 0;
/** Rows deleted per statement, so one prune never runs into the statement time limit. */
const PRUNE_BATCH = 5000;

/**
 * Deletes hits older than a day (no limit looks further back), at most once an hour (on
 * a request, and from the server's hourly timer, src/instrumentation.ts), in batches. A
 * failure waits for the next hour too: never a new prune per request.
 */
export function pruneSoon() {
  if (Date.now() - lastPrune < HOUR) return;
  lastPrune = Date.now();
  const before = new Date(Date.now() - DAY);
  void (async () => {
    // Batches until a short one: everything a day old goes, however much there is.
    for (;;) {
      const old = await limited((tx) =>
        tx
          .select({ id: rateLimitHits.id })
          .from(rateLimitHits)
          .where(lt(rateLimitHits.at, before))
          .limit(PRUNE_BATCH),
      );
      if (!old.length) return;
      await limited((tx) =>
        tx.delete(rateLimitHits).where(
          inArray(
            rateLimitHits.id,
            old.map((r) => r.id),
          ),
        ),
      );
      if (old.length < PRUNE_BATCH) return;
    }
  })().catch(() => {});
}

// --- in memory, when the database can't be reached ------------------------------------

type Counts = Map<string, number[]>;
const visitors: Counts = new Map();
const adminFails: Counts = new Map();
const dailyAi: Counts = new Map();

/** Most keys each capped count keeps in memory. */
const MAX_KEYS = 10_000;

/** After the database couldn't be reached, memory alone is used this long. */
const MEMORY_ONLY_MS = 30_000;
let memoryUntil = 0;
let warned = false;
let lastQueryErrorLog = 0;

const hitsIn = (counts: Counts, key: string, windowMs: number, now: number) =>
  (counts.get(key) ?? []).filter((t) => now - t < windowMs);

/** As dbTake, in memory: all limits checked first, then a hit recorded in each. */
function memoryTake(limits: Limit[]): Refusal | null {
  const now = Date.now();
  for (const l of limits) {
    // Memory is this instance's alone: there the daily budget is a tenth.
    const limit = l.counts === dailyAi ? Math.max(1, Math.floor(l.limit / 10)) : l.limit;
    const recent = hitsIn(l.counts, l.key, l.windowMs, now);
    if (recent.length >= limit) {
      const freeing = recent[recent.length - limit]; // as in the database
      return { limit: l, retryAfter: Math.ceil((freeing + l.windowMs - now) / 1000) };
    }
  }
  for (const l of limits) {
    const recent = hitsIn(l.counts, l.key, l.windowMs, now);
    recent.push(now);
    // Delete then set: the key moves to the end, so the Map's order is least recently
    // used first, and the cap below drops what hasn't been seen for longest.
    l.counts.delete(l.key);
    l.counts.set(l.key, recent);
    if (l.counts !== dailyAi && l.counts.size > MAX_KEYS) {
      // Counts whose hits are all over an hour old first (every capped limit is hourly),
      // then the least recently used, down to 90% of the cap, so the next new addresses
      // don't each pay for another full sweep.
      for (const [k, v] of l.counts) if (!v.some((t) => now - t < HOUR)) l.counts.delete(k);
      for (const k of l.counts.keys()) {
        if (l.counts.size <= MAX_KEYS * 0.9) break;
        l.counts.delete(k);
      }
    }
  }
  return null;
}

/**
 * Checks and records in the database, or in memory while it can't be reached. Any other
 * database error counts only this request in memory (logged), without switching the
 * whole server over: one odd failure mustn't reset everyone's limits.
 */
async function take(limits: Limit[]): Promise<Refusal | null> {
  if (Date.now() >= memoryUntil) {
    try {
      const refusal = await dbTake(limits);
      warned = false; // the next outage is logged again
      pruneSoon();
      return refusal;
    } catch (err) {
      // Too many at once for this key's lock (or a stuck statement): refused, briefly.
      if (isTimeoutError(err))
        return { limit: limits[0], retryAfter: BUSY_RETRY_SECONDS, busy: true };
      if (isConnectionError(err)) {
        memoryUntil = Date.now() + MEMORY_ONLY_MS;
        if (!warned) {
          warned = true;
          console.error("[rate-limit] Database unavailable; counting in memory for now.", err);
        }
      } else if (Date.now() - lastQueryErrorLog > HOUR) {
        // A query error (a missing migration, say) repeats: said what it is, hourly.
        lastQueryErrorLog = Date.now();
        console.error("[rate-limit] Rate limit query failed; counting in memory meanwhile.", err);
      }
    }
  }
  return memoryTake(limits);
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

/**
 * Counts a wrong admin key from this address, checking and recording in one step (so a
 * burst of guesses at once can't all slip under the limit). Returns a 429 once the
 * address has had ADMIN_FAILURES_PER_HOUR in the last hour, or null for a plain 401.
 */
export async function countWrongAdminKey(req: Request): Promise<NextResponse | null> {
  const refusal = await take([
    {
      key: `admin-fail:${ipKey(req)}`,
      limit: ADMIN_FAILURES_PER_HOUR,
      windowMs: HOUR,
      counts: adminFails,
      lock: true,
    },
  ]);
  if (!refusal) return null;
  // The right key still works at once, so the message doesn't tell the admin to wait.
  return tooMany(
    "Too many wrong admin keys from this address. Check the key and try again.",
    refusal.retryAfter,
  );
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
  const who = account ? `account:${account}` : ipKey(req);
  const visitor: Limit = {
    key: `${route}:${who}`,
    limit: LIMITS[route],
    windowMs: HOUR,
    counts: visitors,
    lock: true,
  };
  const daily: Limit = {
    key: "ai-daily",
    limit: DAILY_AI_LIMIT,
    windowMs: DAY,
    counts: dailyAi,
    lock: false,
  };
  const refusal = await take(route === "corrections" ? [visitor] : [visitor, daily]);
  if (!refusal) return null;
  if (refusal.busy) {
    return tooMany(
      "Lots of requests are arriving at once. Try again in a few seconds.",
      refusal.retryAfter,
    );
  }
  if (refusal.limit === daily) {
    return tooMany("The app is very busy today. Please try again tomorrow.", refusal.retryAfter);
  }
  const minutes = Math.max(1, Math.ceil(refusal.retryAfter / 60));
  return tooMany(
    `You've reached the limit for now. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    refusal.retryAfter,
  );
}
