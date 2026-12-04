/**
 * `npm run db:import-corrections [file]`: moves the corrections from the old JSON file
 * (data/corrections.json by default) into the database in DATABASE_URL (ROO-22).
 *
 * It runs once per file and database: it notes each in `<file>.imported`, and refuses a
 * second run into the same database (pass `-- --again` to), which would bring back
 * corrections an admin has deleted since. The file itself is left as it is.
 */
import { appendFileSync, existsSync, readFileSync } from "fs";
import { closeDb, db } from "@/db";
import { loadEnvFiles } from "@/db/env";
import { importCorrections } from "@/db/import-corrections";
import { listCorrections, MAX_PENDING } from "@/lib/corrections";
import { describeDatabase } from "@/db/url";

loadEnvFiles();

// Only ever into the database named: never quietly into the development fallback.
const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "DATABASE_URL is not set: name the database to import into (see .env.example). " +
      "For the development database, set it for this command only: in bash, " +
      "DATABASE_URL=pglite:data/pglite npm run db:import-corrections; in PowerShell, " +
      '$env:DATABASE_URL="pglite:data/pglite"; npm run db:import-corrections.',
  );
  process.exit(1);
}
// An in-memory database is gone when this script ends: nothing would be kept.
if (url === "pglite:memory" || url === "pglite:") {
  console.error("DATABASE_URL names an in-memory database, which this import can't keep.");
  process.exit(1);
}
// The embedded database has no lock: the dev server and this script must not share it.
if (url.startsWith("pglite:")) {
  console.warn("Importing into the embedded database: make sure npm run dev isn't running.");
}
// Named by user, host and database (never the password); embedded ones by full folder.
const target = describeDatabase(url);

const file = process.argv.find((a, i) => i >= 2 && !a.startsWith("--")) ?? "data/corrections.json";
// The note lists each database the file went into: once into each (a trial run into the
// development database doesn't stop the real import).
const note = `${file}.imported`;
const before = existsSync(note) ? readFileSync(note, "utf8") : "";
if (before.includes(`into ${target} on `) && !process.argv.includes("--again")) {
  console.error(
    `${file} was imported into ${target} already. Importing again would bring back ` +
      "corrections deleted since; run with -- --again if you mean it.",
  );
  process.exit(1);
}

let entries: unknown;
try {
  // Some Windows tools save with a byte-order mark, which JSON.parse refuses; a file with
  // only spaces held no corrections.
  entries = JSON.parse(
    readFileSync(file, "utf8")
      .replace(/^\uFEFF/, "")
      .trim() || "[]",
  );
} catch (err) {
  console.error(`Could not read ${file}:`, (err as Error).message);
  process.exit(1);
}
if (!Array.isArray(entries)) {
  console.error(`${file} doesn't hold a list of corrections.`);
  process.exit(1);
}

try {
  const result = await importCorrections(await db(), entries);
  appendFileSync(note, `into ${target} on ${new Date().toISOString()}\n`);
  console.info(
    `${file} → ${target}: ${result.added} added, ${result.skipped} already there` +
      (result.invalid ? `, ${result.invalid} unreadable and left out` : "") +
      (result.clashes
        ? `, ${result.clashes} left out as their id belongs to another correction`
        : "") +
      ".",
  );
  // Old pending ones aren't held to the review queue's limit: say when it's over it, as
  // new corrections are refused until enough are reviewed.
  const pending = (await listCorrections()).filter((c) => c.status === "pending").length;
  if (pending >= MAX_PENDING) {
    console.warn(
      `${pending} corrections now wait for review (the limit is ${MAX_PENDING}): new ones ` +
        "are refused until enough are approved or deleted at /admin/corrections.",
    );
  }
} finally {
  await closeDb();
}
