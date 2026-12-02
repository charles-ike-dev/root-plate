import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { adminLockout, recordAdminFailure } from "./rate-limit";

/**
 * Admin access for reviewing corrections. Set ADMIN_TOKEN (at least 32 characters) in
 * the environment; the corrections page asks for it and sends it as the x-admin-token
 * header. Without ADMIN_TOKEN, admin actions are allowed in development only, and in
 * production the server serves nothing at all (see src/instrumentation.ts).
 * Replacing the key with an admin role on the account is ROO-33 (43).
 */
export const MIN_ADMIN_KEY_LENGTH = 32;

/** Why the configured admin key can't be used, or null when it's fine. Server log only. */
export function adminKeyProblem(): string | null {
  const token = process.env.ADMIN_TOKEN;
  if (!token) {
    return process.env.NODE_ENV === "production"
      ? "ADMIN_TOKEN is not set; it is required in production."
      : null;
  }
  if (token.length < MIN_ADMIN_KEY_LENGTH) {
    return `ADMIN_TOKEN must be at least ${MIN_ADMIN_KEY_LENGTH} characters (a long random string).`;
  }
  return null;
}

export function isAdmin(req: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return process.env.NODE_ENV !== "production";
  // A key too short to be safe is never accepted (production serves nothing with one).
  if (adminKeyProblem()) return false;
  const given = req.headers.get("x-admin-token") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(given), hash(token));
}

let loggedKeyProblem = false;

/**
 * Null when the request may use the admin routes, else the response to send.
 * - After more than ADMIN_FAILURES_PER_HOUR wrong keys from one address in an hour,
 *   every admin request from it gets a 429 for the rest of the hour, the right key
 *   included: an answer that differed for the right key would let guessing go on.
 * - A missing key (the page asking for one) doesn't count as a wrong one.
 * - Known limit: the address comes from x-forwarded-for, which a client can set until
 *   the host's proxy is trusted (ROO-132 · 17.1). Until then a faked address can dodge
 *   the count or lock that address out; the 32-character key is what stops guessing.
 *   A request with no address at all is never locked out (see adminLockout).
 */
export function adminOnly(req: Request): NextResponse | null {
  // The server's own key is unusable (too short): not the visitor's mistake.
  const problem = process.env.ADMIN_TOKEN ? adminKeyProblem() : null;
  if (problem) {
    if (!loggedKeyProblem) console.error(`[admin] ${problem}`);
    loggedKeyProblem = true;
    return NextResponse.json(
      { error: "The admin key isn't set up correctly on the server." },
      { status: 503 },
    );
  }
  const locked = adminLockout(req);
  if (locked) return locked;
  if (isAdmin(req)) return null;
  if (req.headers.get("x-admin-token")) recordAdminFailure(req);
  return NextResponse.json({ error: "Admin key required." }, { status: 401 });
}
