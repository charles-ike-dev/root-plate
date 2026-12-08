import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

/**
 * The host's scheduled jobs (ROO-122): Vercel Cron calls their routes (vercel.json) with
 * `Authorization: Bearer <CRON_SECRET>`, CRON_SECRET being set in the project's
 * environment variables. Anyone else gets a 401, before any database work.
 */
export const MIN_CRON_SECRET_LENGTH = 16;

/** As set: Vercel sends the value as it is, so it is compared as it is. */
const secret = () => process.env.CRON_SECRET ?? "";

/** Why CRON_SECRET can't be used, or null. Server log and the admin's health report. */
export function cronSecretProblem(): string | null {
  const s = secret();
  if (!s) return "CRON_SECRET is not set, so the hourly prune job (vercel.json) is refused.";
  if (s !== s.trim()) return "CRON_SECRET has spaces or line breaks around it: remove them.";
  if (s.length < MIN_CRON_SECRET_LENGTH) {
    return `CRON_SECRET must be at least ${MIN_CRON_SECRET_LENGTH} characters (a long random string).`;
  }
  return null;
}

let loggedProblem = false;

/**
 * Null when the request is the host's scheduled job, else the response to send: a 401
 * for everyone, so an outsider can't tell whether a secret is set. An unusable secret is
 * logged (once) and listed by the admin's health report.
 */
export function cronOnly(req: Request): NextResponse | null {
  // Read first: the request makes the route dynamic, so the build never runs it.
  const given = req.headers.get("authorization") ?? "";
  const problem = cronSecretProblem();
  // Said where the job runs: Vercel's production (elsewhere no secret is needed).
  if (problem && !loggedProblem && process.env.VERCEL_ENV === "production") {
    console.error(`[cron] ${problem}`);
    loggedProblem = true;
  }
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (!problem && timingSafeEqual(hash(given), hash(`Bearer ${secret()}`))) return null;
  return NextResponse.json({ error: "Not allowed." }, { status: 401 });
}
