import { createHmac } from "crypto";
import { and, asc, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { isConnectionError, isTimeoutError, limited, type Tx } from "@/db/limited";
import { rateLimitHits } from "@/db/schema";
import { serverKey } from "@/lib/server-key";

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

/** A whole number from the environment, or the default when it's missing or invalid. */
const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  // A fraction is rounded down, but never below 1: a strict setting stays strict.
  return Number.isFinite(n) && n > 0 ? Math.max(1, Math.floor(n)) : fallback;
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
 * App-wide hourly caps where there's no AI budget to bound them: until addresses can be
 * trusted (ROO-132), made-up ones would otherwise add rows without end. Over them, the
 * request is refused (the right admin key still works).
 */
const ALL_CORRECTIONS_PER_HOUR = num(process.env.RATE_LIMIT_ALL_CORRECTIONS_PER_HOUR, 5000);
const ALL_ADMIN_FAILURES_PER_HOUR = 300;

/**
 * Sign-in, sign-up and password requests (ROO-65 · 32), per hour (see authRateLimit and
 * inboxFull): per address; signing in, per email address with the address; changing a
 * password, per account; emails, per inbox; and sign-ups and emails from everyone
 * together (bounding the table and the emails).
 */
export const AUTH_LIMITS = {
  perAddress: num(process.env.RATE_LIMIT_AUTH_PER_HOUR, 20),
  perEmail: num(process.env.RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR, 10),
  all: num(process.env.RATE_LIMIT_ALL_AUTH_PER_HOUR, 5000),
};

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
 * An address as a key: an HMAC under the server's key (the same on every instance, and a
 * copy of the database can't be turned back into addresses), so a made-up header of any
 * length is a short, fixed key; prefixed, so no header can pass for an account.
 */
const ipKey = (req: Request) => `ip:${hmacKey(clientId(req))}`;

/** A short, fixed key for a value no copy of the database should show (an address). */
const hmacKey = (value: string) =>
  createHmac("sha256", serverKey("rate-limit")).update(value).digest("hex").slice(0, 32);

/** One limit to check: the key, how many hits in how long, its memory counts, and whether
 * it's a visitor's (locked) or the whole app's (not locked; a tenth in memory). */
type Limit = {
  key: string;
  limit: number;
  windowMs: number;
  counts: Counts;
  appWide?: boolean;
};
/** The first limit that refused, and how long until its oldest hit leaves the window. */
type Refusal = { limit: Limit; retryAfter: number; busy?: true };

// --- in the database ------------------------------------------------------------------

/** Tries a key's lock once, never waiting (the retries are in take, between transactions). */
async function tryLock(tx: Tx, name: string): Promise<boolean> {
  const result = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${name})) as got`);
  return Boolean(firstRow<{ got: boolean }>(result)?.got);
}

/**
 * A busy key is tried again a few times, LOCK_RETRY_MS apart, each time in a new
 * transaction: someone sharing the address (a carrier's or an office's) rarely waits
 * more than a moment, and no connection is held while waiting.
 */
const LOCK_TRIES = 4;
const LOCK_RETRY_MS = 50;

/** A raw query's first row: postgres.js gives an array, PGlite `{ rows }`. */
function firstRow<T>(result: unknown): T | undefined {
  const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows;
  return rows?.[0] as T | undefined;
}

/** The wait a request refused for arriving with too many others at once is told. */
const BUSY_RETRY_SECONDS = 5;

/**
 * Checks every limit in one transaction and, only when all allow it, records a hit in
 * each: a request one limit refuses never uses up a place in another. A visitor's key is
 * locked, so two requests at once can't both take its last place: the lock is tried, never
 * waited for, so a burst from one address is refused as busy at once (never counted in
 * empty memory, which would let it through) and can't hold the pool's connections. The
 * app-wide budgets aren't locked (every request would queue on them): a burst can take
 * one a few over.
 */
function dbTake(limits: Limit[]): Promise<Refusal | null> {
  // Never raced against a timer: a raced check could still commit its hit afterwards.
  // Bounded in the database instead (5 s per statement, and no waiting for a lock).
  return limited(async (tx) => {
    for (const l of limits) {
      if (l.appWide) continue;
      if (!(await tryLock(tx, `rate:${l.key}`))) {
        return { limit: l, retryAfter: BUSY_RETRY_SECONDS, busy: true };
      }
    }
    // Taken now the transaction has its connection (a cold start or a wait for one).
    const now = new Date();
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
      // (Pruned between the two reads: a whole window is the longest it can be.)
      const frees = freeing ? freeing.at.getTime() + l.windowMs : now.getTime() + l.windowMs;
      const retryAfter = Math.ceil((frees - now.getTime()) / 1000);
      return { limit: l, retryAfter };
    }
    await tx.insert(rateLimitHits).values(limits.map((l) => ({ key: l.key, at: now })));
    return null;
  });
}

// On globalThis: every route's bundle has its own copy of this module, one prune clock.
const P = ((globalThis as { __rootplateHitsPrune?: { last: number } }).__rootplateHitsPrune ??= {
  last: 0,
});
/** The longest a request's function is kept alive for a prune it started. */
const PRUNE_WAIT_MS = 30_000;
/** Rows deleted per statement, so one prune never runs into the statement time limit. */
const PRUNE_BATCH = 5000;

/**
 * Deletes hits older than a day (no limit looks further back), in batches: everything a
 * day old goes, however much there is: true when done, false if `until` (a time) came
 * first. Throws when the database fails.
 * The host's scheduled job (/api/cron/prune) awaits it; requests use pruneSoon.
 */
export async function pruneOldHits(until = Infinity): Promise<boolean> {
  const before = new Date(Date.now() - DAY);
  // Until a batch deletes nothing: another prune at once (the job, or an instance's own)
  // can make a batch come back short while old hits remain.
  for (;;) {
    const gone = await limited((tx) =>
      tx
        .delete(rateLimitHits)
        .where(
          inArray(
            rateLimitHits.id,
            tx
              .select({ id: rateLimitHits.id })
              .from(rateLimitHits)
              .where(lt(rateLimitHits.at, before))
              .limit(PRUNE_BATCH)
              // Rows another prune is deleting are skipped, never waited for.
              .for("update", { skipLocked: true }),
          ),
        )
        .returning({ id: rateLimitHits.id }),
    );
    if (!gone.length) return true;
    // Past the deadline, a short batch most likely took the last ones (any it skipped
    // are another prune's to delete): only a full one means more is left.
    if (Date.now() > until) return gone.length < PRUNE_BATCH;
  }
}

/**
 * Runs pruneOldHits at most once an hour (on a request, and from the server's hourly
 * timer, src/instrumentation.ts), without waiting for it. A failure waits for the next
 * hour too: never a new prune per request.
 */
export function pruneSoon() {
  if (Date.now() - P.last < HOUR) return;
  P.last = Date.now();
  const pruning = pruneOldHits().catch((err) => {
    // A prune that keeps failing lets the table grow: said, at most hourly (it runs hourly).
    console.error("[rate-limit] Could not delete old rate limit hits.", err);
  });
  // A serverless function stays alive for it, but never past PRUNE_WAIT_MS: a stalled
  // database or a long backlog mustn't keep a person's request running (and billed).
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const waited = new Promise<void>((done) => (timer = setTimeout(done, PRUNE_WAIT_MS)));
    after(Promise.race([pruning, waited]).finally(() => clearTimeout(timer)));
  } catch {
    // Outside a request (the server's hourly timer): it runs all the same, unwaited.
    clearTimeout(timer);
  }
}

// --- in memory, when the database can't be reached ------------------------------------

type Counts = Map<string, number[]>;
const visitors: Counts = new Map();
const adminFails: Counts = new Map();
const appWide: Counts = new Map();

/** Most keys each capped count keeps in memory. */
const MAX_KEYS = 10_000;

/** After the database couldn't be reached, memory alone is used this long. */
const MEMORY_ONLY_MS = 30_000;
let memoryUntil = 0;
let warned = false;
let lastQueryErrorLog = 0;
let lastCapLog = 0;
let lastAuthCapLog = 0;

const hitsIn = (counts: Counts, key: string, windowMs: number, now: number) =>
  (counts.get(key) ?? []).filter((t) => now - t < windowMs);

/** As dbTake, in memory: all limits checked first, then a hit recorded in each. */
function memoryTake(limits: Limit[]): Refusal | null {
  const now = Date.now();
  for (const l of limits) {
    // Memory is this instance's alone: there the daily budget is a tenth.
    const limit = l.appWide ? Math.max(1, Math.floor(l.limit / 10)) : l.limit;
    const recent = hitsIn(l.counts, l.key, l.windowMs, now);
    if (recent.length >= limit) {
      const freeing = recent[recent.length - limit]; // as in the database
      return { limit: l, retryAfter: Math.ceil((freeing + l.windowMs - now) / 1000) };
    }
  }
  memoryRecord(limits, now);
  return null;
}

/** Records a hit for each limit in memory (also after a database check, to mirror it). */
function memoryRecord(limits: Limit[], now = Date.now()) {
  for (const l of limits) {
    const recent = hitsIn(l.counts, l.key, l.windowMs, now);
    recent.push(now);
    // Delete then set: the key moves to the end, so the Map's order is least recently
    // used first, and the cap below drops what hasn't been seen for longest.
    l.counts.delete(l.key);
    l.counts.set(l.key, recent);
    if (!l.appWide && l.counts.size > MAX_KEYS) {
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
}

/**
 * Checks and records in the database, retrying a busy key a few times between
 * transactions. After any database error, this server counts in memory for
 * MEMORY_ONLY_MS (memory mirrors every count the database allowed, so it doesn't start
 * from nothing) rather than pay a slow failure on every request.
 */
async function take(limits: Limit[]): Promise<Refusal | null> {
  if (Date.now() >= memoryUntil) {
    try {
      let refusal = await dbTake(limits);
      for (let attempt = 0; refusal?.busy && attempt < LOCK_TRIES; attempt++) {
        await new Promise((r) => setTimeout(r, LOCK_RETRY_MS));
        refusal = await dbTake(limits);
      }
      warned = false; // the next outage is logged again
      pruneSoon();
      // Memory keeps the same counts, so a fallback starts from them, not from nothing.
      if (!refusal) memoryRecord(limits);
      return refusal;
    } catch (err) {
      // Any database error: memory for a while, rather than a slow failure per request.
      memoryUntil = Date.now() + MEMORY_ONLY_MS;
      if (isConnectionError(err)) {
        if (!warned) {
          warned = true;
          console.error("[rate-limit] Database unavailable; counting in memory for now.", err);
        }
      } else if (Date.now() - lastQueryErrorLog > HOUR) {
        // A query error or a statement timeout (a missing migration, an overloaded
        // database) repeats: said what it is, hourly, and counted in memory for a while.
        lastQueryErrorLog = Date.now();
        const what = isTimeoutError(err) ? "timed out" : "failed";
        console.error(
          `[rate-limit] A rate limit query ${what}; counting in memory meanwhile.`,
          err,
        );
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
    },
    {
      key: "admin-fail-all",
      limit: ALL_ADMIN_FAILURES_PER_HOUR,
      windowMs: HOUR,
      counts: appWide,
      appWide: true,
    },
  ]);
  if (!refusal) return null;
  if (refusal.busy) {
    return tooMany(
      "Too many admin requests at once from this address. Try again shortly.",
      refusal.retryAfter,
    );
  }
  if (refusal.limit.appWide) {
    return tooMany(
      "Too many wrong admin keys are being tried right now. Try again later.",
      refusal.retryAfter,
    );
  }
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
  };
  const daily: Limit = {
    key: "ai-daily",
    limit: DAILY_AI_LIMIT,
    windowMs: DAY,
    counts: appWide,
    appWide: true,
  };
  const allCorrections: Limit = {
    key: "corrections-all",
    limit: ALL_CORRECTIONS_PER_HOUR,
    windowMs: HOUR,
    counts: appWide,
    appWide: true,
  };
  const refusal = await take([visitor, route === "corrections" ? allCorrections : daily]);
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
  if (refusal.limit === allCorrections) {
    // Far above real use: reaching it means a flood, worth a look (and an alert later).
    if (Date.now() - lastCapLog > HOUR) {
      lastCapLog = Date.now();
      console.error("[rate-limit] The app-wide corrections cap was reached: a flood?");
    }
    return tooMany(
      "Lots of corrections are arriving right now. Try again later.",
      refusal.retryAfter,
    );
  }
  const minutes = Math.max(1, Math.ceil(refusal.retryAfter / 60));
  return tooMany(
    `You've reached the limit for now. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    refusal.retryAfter,
  );
}

/**
 * What an auth request does, for its limits: `sign-in` checks a password or a token
 * (signing in, resetting or changing a password); `send` emails someone or makes an
 * account (sign-up, a reset link, a confirmation link).
 */
export type AuthRequestKind = "sign-in" | "send";

/**
 * For sign-in, sign-up and password requests (ROO-65 · 32, app/api/auth): a 429 when the
 * request is over AUTH_LIMITS, else null. Every attempt counts, right or wrong (a failed
 * sign-in can't be told apart from one in progress without holding the limit's lock).
 *
 * - Always per address.
 * - Signing in, also per email address and address together (perEmail): guessing one
 *   person's password is slow from any one address, and nobody elsewhere uses up the
 *   person's own attempts. Never per email alone: any count low enough to stop guessing
 *   would let anyone lock the person out, and one too high to do that stops nothing.
 *   Until addresses can be trusted (ROO-132, which the sign-in page waits for), made-up
 *   ones get round the per-address counts; after it, they hold.
 * - Changing a password (`account`, the signed-in person): per account too, so a stolen
 *   session can't guess the current password from many addresses.
 * - Sending (sign-ups, email links), from everyone together. Signing in is never in that
 *   app-wide cap, so a flood can't stop people signing in; a flood of made-up addresses
 *   can only stop new sign-ups and reset emails for the hour (bounding the email bill).
 *   Each inbox has its own quiet limit (inboxFull).
 */
export async function authRateLimit(
  req: Request,
  kind: AuthRequestKind,
  { email, account }: { email?: string; account?: string } = {},
): Promise<NextResponse | null> {
  const address: Limit = {
    key: `auth:${ipKey(req)}`,
    limit: AUTH_LIMITS.perAddress,
    windowMs: HOUR,
    counts: visitors,
  };
  const limits: Limit[] = [address];
  const named = email?.trim().toLowerCase();
  if (named && kind === "sign-in") {
    limits.push({
      key: `auth:email-ip:${hmacKey(`${named}
${clientId(req)}`)}`,
      limit: AUTH_LIMITS.perEmail,
      windowMs: HOUR,
      counts: visitors,
    });
  }
  if (account) {
    limits.push({
      key: `auth:account:${account}`,
      limit: AUTH_LIMITS.perEmail,
      windowMs: HOUR,
      counts: visitors,
    });
  }
  const all: Limit = {
    key: "auth-send-all",
    limit: AUTH_LIMITS.all,
    windowMs: HOUR,
    counts: appWide,
    appWide: true,
  };
  if (kind === "send") limits.push(all);
  const refusal = await take(limits);
  if (!refusal) return null;
  if (refusal.busy) {
    return tooMany(
      "Lots of requests are arriving at once. Try again in a few seconds.",
      refusal.retryAfter,
    );
  }
  if (refusal.limit === all) {
    if (Date.now() - lastAuthCapLog > HOUR) {
      lastAuthCapLog = Date.now();
      console.error("[rate-limit] The app-wide sign-up and email cap was reached: an attack?");
    }
    return tooMany(
      "Lots of requests like this are arriving right now. Try again later.",
      refusal.retryAfter,
    );
  }
  const minutes = Math.max(1, Math.ceil(refusal.retryAfter / 60));
  return tooMany(
    `Too many attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    refusal.retryAfter,
  );
}

/** One inbox's count of emailed links (reset, confirmation, a new address's). */
const inboxLimit = (email: string): Limit => ({
  key: `auth:inbox:${hmacKey(email.trim().toLowerCase())}`,
  limit: AUTH_LIMITS.perEmail,
  windowMs: HOUR,
  counts: visitors,
});

/**
 * Whether one email address has been sent its AUTH_LIMITS.perEmail links this hour. The
 * caller then answers as if it had sent another and sends nothing: no inbox is flooded,
 * and a flood can't make the owner's own request fail (the links sent still work). Only
 * links actually sent count (countInboxEmail, after the request succeeds), so refused
 * requests can't fill it. Read without a lock: two at once may send one over.
 */
export async function inboxFull(email: string): Promise<boolean> {
  const l = inboxLimit(email);
  if (Date.now() >= memoryUntil) {
    try {
      const since = new Date(Date.now() - l.windowMs);
      const [{ hits }] = await limited((tx) =>
        tx
          .select({ hits: count() })
          .from(rateLimitHits)
          .where(and(eq(rateLimitHits.key, l.key), gt(rateLimitHits.at, since))),
      );
      return hits >= l.limit;
    } catch {
      // Counted in memory below (take logs a database that keeps failing).
    }
  }
  return hitsIn(l.counts, l.key, l.windowMs, Date.now()).length >= l.limit;
}

/** Counts a link sent to this inbox (after the request that sent it succeeded). */
export async function countInboxEmail(email: string): Promise<void> {
  const l = inboxLimit(email);
  memoryRecord([l]);
  if (Date.now() < memoryUntil) return;
  try {
    await limited((tx) => tx.insert(rateLimitHits).values({ key: l.key, at: new Date() }));
  } catch (err) {
    console.error("[rate-limit] Could not count an emailed link.", err);
  }
}
