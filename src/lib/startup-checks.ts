import { databaseUrl } from "@/db";
import { adminKeyProblem } from "./admin";

/**
 * In production the server refuses to start without a database (corrections live there
 * since ROO-22): it logs why and exits, rather than answer every correction with a 500.
 * Development falls back to an embedded database (src/db/index.ts), so it never stops.
 */
export function checkDatabase() {
  if (databaseUrl()) return;
  console.error(
    "[db] Not starting: DATABASE_URL is not set (see .env.example and the README, Database).",
  );
  process.exit(1);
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
