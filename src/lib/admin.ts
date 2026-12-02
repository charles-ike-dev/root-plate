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

/**
 * Null when the request may use the admin routes, else the response to send.
 * - The right key always works: a lockout that refused it would let anyone lock the
 *   admin out (addresses can be shared or faked), and a 32-character random key can't
 *   be guessed anyway.
 * - Wrong keys beyond ADMIN_FAILURES_PER_HOUR from one address in an hour get a 429.
 * - A missing key (the page asking for one) doesn't count as a wrong one.
 */
export function adminOnly(req: Request): NextResponse | null {
  if (isAdmin(req)) return null;
  // The server's own key is unusable (too short): not the visitor's mistake.
  const problem = process.env.ADMIN_TOKEN ? adminKeyProblem() : null;
  if (problem) {
    console.error(`[admin] ${problem}`);
    return NextResponse.json(
      { error: "The admin key isn't set up correctly on the server." },
      { status: 503 },
    );
  }
  if (!req.headers.get("x-admin-token")) {
    return NextResponse.json({ error: "Admin key required." }, { status: 401 });
  }
  const locked = adminLockout(req);
  if (locked) return locked;
  recordAdminFailure(req);
  return NextResponse.json({ error: "Admin key required." }, { status: 401 });
}
