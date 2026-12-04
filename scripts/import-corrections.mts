/**
 * `npm run db:import-corrections [file]`: moves the corrections from the old JSON file
 * (data/corrections.json by default) into the database in DATABASE_URL (ROO-22). Safe to
 * run again: nothing is added twice. The file is left as it is; delete it once checked.
 */
import { readFileSync } from "fs";
import { db } from "@/db";
import { loadEnvFiles } from "@/db/env";
import { importCorrections } from "@/db/import-corrections";

loadEnvFiles();

const file = process.argv[2] ?? "data/corrections.json";
let entries: unknown;
try {
  // Some Windows tools save with a byte-order mark, which JSON.parse refuses.
  entries = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "") || "[]");
} catch (err) {
  console.error(`Could not read ${file}:`, (err as Error).message);
  process.exit(1);
}
if (!Array.isArray(entries)) {
  console.error(`${file} doesn't hold a list of corrections.`);
  process.exit(1);
}

const result = await importCorrections(await db(), entries);
console.info(
  `${file}: ${result.added} added, ${result.skipped} already there` +
    (result.invalid ? `, ${result.invalid} unreadable and left out` : "") +
    ".",
);
// The database connection would keep the process open.
process.exit(0);
