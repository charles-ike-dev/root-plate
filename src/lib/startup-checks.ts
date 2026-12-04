import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { databaseUrl } from "@/db";
import { describeDatabase } from "@/db/url";
import { adminKeyProblem } from "./admin";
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
 * AI cost records used to be files in data/ai-usage (before ROO-9 moved them to the
 * database). They are no longer read (old days are still pruned, in ai-usage.ts), so
 * say so while any are left: they can be deleted.
 */
export function warnOldUsageFiles() {
  const data = path.join(process.cwd(), "data");
  let days: string[] = [];
  try {
    days = readdirSync(path.join(data, "ai-usage")).filter((n) => OLD_DAY_FILE.test(n));
  } catch {
    // No folder: nothing left.
  }
  const old = [
    ...(days.length ? ["ai-usage"] : []),
    ...(existsSync(path.join(data, "ai-usage.jsonl")) ? ["ai-usage.jsonl"] : []),
  ];
  if (!old.length) return;
  const [them, are] = old.length > 1 ? ["them", "aren't"] : ["it", "isn't"];
  console.warn(
    `[ai] ${old.map((n) => `data/${n}`).join(" and ")} ${are} read any more: AI cost records ` +
      `are in the database now (old days are still deleted after ${USAGE_KEEP_DAYS} days). ` +
      `Delete ${them} when you no longer need the old records.`,
  );
}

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
