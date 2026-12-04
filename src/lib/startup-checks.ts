import { existsSync } from "fs";
import path from "path";
import { databaseUrl } from "@/db";

/**
 * Corrections used to live in data/corrections.json (before ROO-22). One that was never
 * moved into the database is no longer read, so say so rather than lose them quietly.
 */
export function warnUnimportedCorrections() {
  const file = path.join(process.cwd(), "data", "corrections.json");
  if (!existsSync(file) || existsSync(`${file}.imported`)) return;
  console.warn(
    "[db] data/corrections.json isn't read any more: move its corrections into the " +
      "database with npm run db:import-corrections (README: Database).",
  );
}
import { adminKeyProblem } from "./admin";

/**
 * In production the server refuses to start without a database (corrections live there
 * since ROO-22): it logs why and exits, rather than answer every correction with a 500.
 * Development falls back to an embedded database (src/db/index.ts), so it never stops.
 */
export function checkDatabase() {
  const url = databaseUrl();
  if (!url) {
    console.error(
      "[db] Not starting: DATABASE_URL is not set (see .env.example and the README, Database).",
    );
    process.exit(1);
  }
  // The embedded database keeps data in one process and on local disk: never production,
  // except for the browser tests' own production build (playwright.config.ts).
  if (
    process.env.NODE_ENV === "production" &&
    url.startsWith("pglite:") &&
    process.env.ALLOW_EMBEDDED_DATABASE !== "1"
  ) {
    console.error(
      "[db] Not starting: DATABASE_URL is an embedded database (pglite:), which production " +
        "can't use. Set it to the Postgres connection (see .env.example).",
    );
    process.exit(1);
  }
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
