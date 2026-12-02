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
 * Null when the request may use the admin routes, else the response to send. After
 * ADMIN_FAILURES_PER_HOUR wrong keys from one address, every admin request from it is
 * refused with a 429 for the rest of the hour, even one with the right key, so the key
 * can't be guessed by trying.
 */
export function adminOnly(req: Request): NextResponse | null {
  const locked = adminLockout(req);
  if (locked) return locked;
  if (isAdmin(req)) return null;
  // A wrong key counts; no key at all (the page asking for one) doesn't.
  if (req.headers.get("x-admin-token")) recordAdminFailure(req);
  return NextResponse.json({ error: "Admin key required." }, { status: 401 });
}
