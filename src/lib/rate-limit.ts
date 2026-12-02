import { NextResponse } from "next/server";

/**
 * In-memory rate limits, so a public URL can't run up the API bill.
 * They live in server memory: they reset on restart, and on serverless hosts each
 * instance counts separately. Phase 2 can move them to the database or Redis.
 *
 * Three separate counts, so a flood in one can't push another out of memory:
 * - visitors: per address and route, capped at MAX_KEYS (expired counts dropped first,
 *   then the least recently used; until addresses can be trusted, ROO-132, a flood of
 *   made-up ones can push out a visitor's count early);
 * - adminFails: wrong admin keys per address, capped the same way (until addresses
 *   can be trusted, ROO-132, a flood of made-up ones can push a lockout out);
 * - dailyAi: the app-wide daily AI budget, never dropped.
 */
type Counts = Map<string, number[]>;
const visitors: Counts = new Map();
const adminFails: Counts = new Map();
const dailyAi: Counts = new Map();

const HOUR = 60 * 60 * 1000;
/** Most keys each capped count keeps in memory. */
const MAX_KEYS = 10_000;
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

/**
 * The count for a request with no address. `next start` fills x-forwarded-for from the
 * connection when it's missing, so only a request that sent an empty one lands here.
 */
const UNKNOWN = "unknown-address";

export function clientId(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || UNKNOWN;
}

/** The hits of `key` still inside the window. */
function recentHits(counts: Counts, key: string, windowMs: number, now = Date.now()) {
  return (counts.get(key) ?? []).filter((t) => now - t < windowMs);
}

/** Records a hit and returns whether it is within `limit` hits per `windowMs`. */
function take(
  counts: Counts,
  key: string,
  limit: number,
  windowMs: number,
): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const recent = recentHits(counts, key, windowMs, now);
  const ok = recent.length < limit;
  if (ok) recent.push(now);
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

function tooMany(message: string, retryAfter: number) {
  return NextResponse.json(
    { error: message },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

/** Wrong admin keys allowed per address per hour before admin access is refused. */
export const ADMIN_FAILURES_PER_HOUR = 10;

function adminLocked(retryAfter: number) {
  // The right key still works at once, so the message doesn't tell the admin to wait.
  return tooMany(
    "Too many wrong admin keys from this address. Check the key and try again.",
    retryAfter,
  );
}

/** A 429 when this address has had ADMIN_FAILURES_PER_HOUR wrong keys in the last hour. */
export function adminLockout(req: Request): NextResponse | null {
  const id = clientId(req);
  const now = Date.now();
  const recent = recentHits(adminFails, id, HOUR, now);
  if (recent.length < ADMIN_FAILURES_PER_HOUR) return null;
  return adminLocked(Math.ceil((recent[0] + HOUR - now) / 1000));
}

/** Records a wrong admin key (after the hour's allowance, adminLockout refuses). */
export function recordAdminFailure(req: Request) {
  take(adminFails, clientId(req), ADMIN_FAILURES_PER_HOUR, HOUR);
}

/**
 * Returns a 429 response when the visitor (or the whole app, for AI calls) is over
 * its limit, or null when the request may go ahead.
 */
export function rateLimit(req: Request, route: keyof typeof LIMITS): NextResponse | null {
  const visitor = take(visitors, `${route}:${clientId(req)}`, LIMITS[route], HOUR);
  if (!visitor.ok) {
    const minutes = Math.max(1, Math.ceil(visitor.retryAfter / 60));
    return tooMany(
      `You've reached the limit for now. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      visitor.retryAfter,
    );
  }
  if (route !== "corrections") {
    const daily = take(dailyAi, "ai", DAILY_AI_LIMIT, DAY);
    if (!daily.ok) {
      return tooMany("The app is very busy today. Please try again tomorrow.", daily.retryAfter);
    }
  }
  return null;
}
