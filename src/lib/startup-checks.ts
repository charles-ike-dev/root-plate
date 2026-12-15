import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { databaseUrl } from "@/db";
import { describeDatabase } from "@/db/url";
import { adminKeyProblem } from "./admin";
import { GOOGLE_SIGN_IN_READY } from "@/lib/site";
import { cronSecretProblem } from "./cron";
import { EMAIL_REQUIRED, emailProblem } from "@/lib/email";
import { siteUrl } from "@/lib/seo";
import { OLD_DAY_FILE, USAGE_KEEP_DAYS } from "./ai-usage";
import { photoLinkProblem, photoStorageProblem } from "./photo-storage";

/**
 * Corrections used to live in data/corrections.json (before ROO-22). One that was never
 * moved into the database is no longer read, so say so rather than lose them quietly.
 */
export function warnUnimportedCorrections() {
  const file = path.join(process.cwd(), "data", "corrections.json");
  const note = `${file}.imported`;
  // Imported into this database (the script notes each one), not only somewhere else.
  const into = `into ${describeDatabase(databaseUrl())} on `;
  if (!existsSync(file) || (existsSync(note) && readFileSync(note, "utf8").includes(into))) return;
  console.warn(
    "[db] data/corrections.json isn't read any more, and hasn't been moved into this " +
      "database: run npm run db:import-corrections (README: Database).",
  );
}

/**
 * AI cost records used to be day files in data/ai-usage (before ROO-9 moved them to the
 * database). They are no longer read, so the report doesn't count them; each day is
 * still deleted at USAGE_KEEP_DAYS (ai-usage.ts, which also deletes the older single
 * data/ai-usage.jsonl at once, logging it). Say so while any day is left.
 */
export function warnOldUsageFiles() {
  let days: string[] = [];
  try {
    days = readdirSync(path.join(process.cwd(), "data", "ai-usage")).filter((n) =>
      OLD_DAY_FILE.test(n),
    );
  } catch {
    // No folder: nothing left.
  }
  if (!days.length) return;
  console.warn(
    `[ai] data/ai-usage isn't read any more: AI cost records are in the database now, so ` +
      `the report doesn't count these ${days.length} old days (each is deleted once ` +
      `${USAGE_KEEP_DAYS} days old). Delete the folder when you no longer need them.`,
  );
}

/**
 * In production the server refuses to start without a database (corrections live there
 * since ROO-22): it logs why and exits, rather than answer every correction with a 500.
 * Development falls back to an embedded database (src/db/index.ts), so it never stops.
 */
export function checkDatabase() {
  const problem = databaseProblem();
  if (!problem) return;
  console.error(`[db] Not starting: ${problem}`);
  process.exit(1);
}

/** Why the configured database can't be used, or null. Server log and health report. */
export function databaseProblem(): string | null {
  const url = databaseUrl();
  if (!url) return "DATABASE_URL is not set (see .env.example and the README, Database).";
  // The embedded database keeps data in one process and on local disk: never production,
  // except for the browser tests' own production build (playwright.config.ts).
  if (
    process.env.NODE_ENV === "production" &&
    url.startsWith("pglite:") &&
    process.env.ALLOW_EMBEDDED_DATABASE !== "1"
  ) {
    return (
      "DATABASE_URL is an embedded database (pglite:), which production can't use. " +
      "Set it to the Postgres connection (see .env.example)."
    );
  }
  return null;
}

/**
 * Settings the server runs without, but not as it should (ROO-122): logged at startup,
 * and listed by the health report (/api/health). Without ANTHROPIC_API_KEY every analysis
 * answers 503 (the browser tests' build runs without one, so it doesn't stop the server);
 * on Vercel's production without CRON_SECRET, the scheduled prune is refused, and a quiet site keeps
 * rate limit hits and AI cost records past the privacy policy's limits. Without email
 * (RESEND_API_KEY, EMAIL_FROM) in production, nothing can be sent (lib/email.ts).
 */
export function settingProblems(): string[] {
  const problems: string[] = [];
  if (!process.env.ANTHROPIC_API_KEY) problems.push("ANTHROPIC_API_KEY is not set.");
  const email = emailProblem();
  if (email && EMAIL_REQUIRED) problems.push(email);
  const cron = cronSecretProblem();
  // Vercel runs cron jobs on production deployments only; previews set VERCEL too.
  if (cron && process.env.VERCEL_ENV === "production") problems.push(cron);
  return problems;
}

export function warnSettings() {
  if (process.env.NODE_ENV !== "production") return;
  for (const problem of settingProblems()) console.error(`[setup] ${problem}`);
  // Shared links and the sitemap need the site's own address (ROO-118).
  // A warning, not a health problem: the site works, only its shared links don't. Caught
  // whether the address is missing or isn't one (siteUrl falls back to localhost).
  const site = siteUrl();
  if (site.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(site.hostname)) {
    console.warn(
      `[setup] Shared links and the sitemap use ${site.origin}: set NEXT_PUBLIC_SITE_URL to the site's https:// address when building.`,
    );
  }
  // Before a feature sends email, its setup is only a warning (EMAIL_REQUIRED).
  const email = emailProblem();
  if (email && !EMAIL_REQUIRED) console.warn(`[setup] ${email}`);
  const google = googleSignInProblem();
  if (google) console.warn(`[setup] ${google}`);
}

/**
 * Half a Google client (lib/auth.ts turns Google sign-in on only with both), or a whole
 * one while the code still keeps Google off (GOOGLE_SIGN_IN_READY, ROO-67), or null.
 */
export function googleSignInProblem(ready = GOOGLE_SIGN_IN_READY): string | null {
  const id = Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
  const secret = Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim());
  if (id && secret && !ready) {
    return "Google sign-in stays off until the sign-in page ships (GOOGLE_SIGN_IN_READY in src/lib/site.ts, ROO-67), though its keys are set.";
  }
  if (id === secret) return null;
  return `Google sign-in stays off: ${id ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"} is not set (README: Sign-in).`;
}

/**
 * In production the server refuses to start without photo storage (ROO-24), as it does
 * without a database, rather than fail on the first saved meal. A SUPABASE_URL the
 * Content Security Policy won't show photos from is only warned about.
 */
export function checkPhotoStorage() {
  const problem = photoStorageProblem();
  if (problem && process.env.NODE_ENV !== "production") {
    // Development: say so and keep going (saving a photo fails with the same reason).
    console.warn(`[photos] ${problem} (see .env.example).`);
  } else if (problem) {
    console.error(`[photos] Not starting: ${problem} (see .env.example).`);
    process.exit(1);
  }
  const links = photoLinkProblem();
  if (links) console.warn(`[photos] ${links}`);
}

/**
 * In production the server refuses to start without a usable admin key: it logs why
 * and exits, so a deploy missing ADMIN_TOKEN fails loudly at once (the admin routes
 * would refuse everyone anyway; this makes the mistake visible). In development it
 * only warns. Node.js only (see src/instrumentation.ts).
 */
export function checkAdminKey() {
  const problem = adminKeyProblem();
  if (!problem) return;
  if (process.env.NODE_ENV !== "production") return console.warn(`[admin] ${problem}`);
  console.error(`[admin] Not starting: ${problem}`);
  process.exit(1);
}
