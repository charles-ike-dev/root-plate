import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { countWrongAdminKey } from "./rate-limit";
import { isSendableKey, MIN_ADMIN_KEY_LENGTH } from "./admin-key";

/**
 * Admin access for reviewing corrections. Set ADMIN_TOKEN (at least 32 characters) in
 * the environment; the corrections page asks for it and sends it as the x-admin-token
 * header. Without ADMIN_TOKEN, admin actions are allowed in development only, and
 * production won't start (see src/instrumentation.ts).
 * Replacing the key with an admin role on the account is ROO-33 (43).
 */
export { MIN_ADMIN_KEY_LENGTH };
const MIN_DISTINCT_CHARACTERS = 8;

/**
 * The configured key, trimmed: a space or newline pasted into a host's settings would
 * otherwise count toward the length and never match what the admin types.
 */
const configuredKey = () => process.env.ADMIN_TOKEN?.trim() ?? "";

/** Why the configured admin key can't be used, or null when it's fine. Server log only. */
export function adminKeyProblem(): string | null {
  const token = configuredKey();
  if (!token) {
    return process.env.NODE_ENV === "production"
      ? "ADMIN_TOKEN is not set; it is required in production."
      : null;
  }
  if (!isSendableKey(token)) {
    return "ADMIN_TOKEN has characters a browser can't send (only printable ASCII: a pasted curly quote or en dash can't be typed in).";
  }
  if (token.length < MIN_ADMIN_KEY_LENGTH) {
    return `ADMIN_TOKEN must be at least ${MIN_ADMIN_KEY_LENGTH} characters (a long random string).`;
  }
  // Long but not random ("aaaa…", "abcdabcd…"): too easy to guess. This only catches
  // the obvious mistakes; a real key comes from `openssl rand -hex 32`.
  if (new Set(token).size < MIN_DISTINCT_CHARACTERS || /^(.+)\1+$/.test(token)) {
    return `ADMIN_TOKEN must be a random string (at least ${MIN_DISTINCT_CHARACTERS} different characters).`;
  }
  return null;
}

export function isAdmin(req: Request): boolean {
  const token = configuredKey();
  if (!token) return process.env.NODE_ENV !== "production";
  // A key too short or too simple is never accepted (production won't start with one).
  if (adminKeyProblem()) return false;
  const given = req.headers.get("x-admin-token") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(given), hash(token));
}

let loggedKeyProblem = false;

/**
 * Null when the request may use the admin routes, else the response to send.
 * - Wrong keys beyond ADMIN_FAILURES_PER_HOUR from one address in any hour get a 429.
 * - The right key always works. The address comes from x-forwarded-for, which a client
 *   can set until the host's proxy is trusted (ROO-132 · 17.1), so a lockout that
 *   refused the right key would let anyone lock the admin out. Guessing is stopped by
 *   the key itself: 32+ random characters can't be guessed, whatever the rate.
 * - A missing key (the page asking for one) doesn't count as a wrong one.
 */
export async function adminOnly(req: Request): Promise<NextResponse | null> {
  // The server's own key is unusable (too short or too simple): not the visitor's mistake.
  const problem = configuredKey() ? adminKeyProblem() : null;
  if (problem) {
    if (!loggedKeyProblem) console.error(`[admin] ${problem}`);
    loggedKeyProblem = true;
    return NextResponse.json(
      { error: "The admin key isn't set up correctly on the server." },
      { status: 503 },
    );
  }
  if (isAdmin(req)) return null;
  if (!req.headers.get("x-admin-token")) {
    return NextResponse.json({ error: "Admin key required." }, { status: 401 });
  }
  // Counted and checked in one step: a 429 past the hour's allowance, else a plain 401.
  const locked = await countWrongAdminKey(req);
  if (locked) return locked;
  return NextResponse.json({ error: "Admin key required." }, { status: 401 });
}
