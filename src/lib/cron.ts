import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { UNAVAILABLE } from "./api-helpers";

/**
 * The host's scheduled jobs (ROO-122): Vercel Cron calls their routes (vercel.json) with
 * `Authorization: Bearer <CRON_SECRET>`, CRON_SECRET being set in the project's
 * environment variables. Anyone else gets a 401, before any database work.
 */
export const MIN_CRON_SECRET_LENGTH = 16;

const secret = () => process.env.CRON_SECRET?.trim() ?? "";

/** Why CRON_SECRET can't be used, or null. Server log and the admin's health report. */
export function cronSecretProblem(): string | null {
  const s = secret();
  if (!s) return "CRON_SECRET is not set, so the hourly prune job (vercel.json) is refused.";
  if (s.length < MIN_CRON_SECRET_LENGTH) {
    return `CRON_SECRET must be at least ${MIN_CRON_SECRET_LENGTH} characters (a long random string).`;
  }
  return null;
}

let loggedProblem = false;

/** Null when the request is the host's scheduled job, else the response to send. */
export function cronOnly(req: Request): NextResponse | null {
  // Read first: the request makes the route dynamic, so the build never runs it.
  const given = req.headers.get("authorization") ?? "";
  const problem = cronSecretProblem();
  if (problem) {
    if (!loggedProblem) console.error(`[cron] ${problem}`);
    loggedProblem = true;
    return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
  }
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (timingSafeEqual(hash(given), hash(`Bearer ${secret()}`))) return null;
  return NextResponse.json({ error: "Not allowed." }, { status: 401 });
}
