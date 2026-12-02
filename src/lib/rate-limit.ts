import { NextResponse } from "next/server";

/**
 * In-memory rate limits, so a public URL can't run up the API bill.
 * They live in server memory: they reset on restart, and on serverless hosts each
 * instance counts separately. Phase 2 can move them to the database or Redis.
 */
const hits = new Map<string, number[]>();

const HOUR = 60 * 60 * 1000;
/** Most visitors (keys) the counts keep in memory. */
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

export function clientId(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || "local";
}

/** Records a hit and returns true if it is within `limit` hits per `windowMs`. */
function take(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfter: Math.ceil((recent[0] + windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < DAY)) hits.delete(k);
    // Still too many (say, a flood of made-up addresses): drop the oldest, so memory
    // stays bounded. Map keeps insertion order, oldest first.
    for (const k of hits.keys()) {
      if (hits.size <= MAX_KEYS) break;
      hits.delete(k);
    }
  }
  return { ok: true, retryAfter: 0 };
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
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return tooMany(
    `Too many wrong admin keys. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    retryAfter,
  );
}

/** A 429 when this address has used up its wrong admin keys for the hour, else null. */
export function adminLockout(req: Request): NextResponse | null {
  const now = Date.now();
  const key = `admin-fail:${clientId(req)}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < HOUR);
  if (recent.length < ADMIN_FAILURES_PER_HOUR) return null;
  return adminLocked(Math.ceil((recent[0] + HOUR - now) / 1000));
}

/** Records a wrong admin key (after the hour's allowance, adminLockout refuses). */
export function recordAdminFailure(req: Request) {
  take(`admin-fail:${clientId(req)}`, ADMIN_FAILURES_PER_HOUR, HOUR);
}

/**
 * Returns a 429 response when the visitor (or the whole app, for AI calls) is over
 * its limit, or null when the request may go ahead.
 */
export function rateLimit(req: Request, route: keyof typeof LIMITS): NextResponse | null {
  const visitor = take(`${route}:${clientId(req)}`, LIMITS[route], HOUR);
  if (!visitor.ok) {
    const minutes = Math.max(1, Math.ceil(visitor.retryAfter / 60));
    return tooMany(
      `You've reached the limit for now. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      visitor.retryAfter,
    );
  }
  if (route !== "corrections") {
    const global = take("ai:global", DAILY_AI_LIMIT, DAY);
    if (!global.ok) {
      return tooMany("The app is very busy today. Please try again tomorrow.", global.retryAfter);
    }
  }
  return null;
}
