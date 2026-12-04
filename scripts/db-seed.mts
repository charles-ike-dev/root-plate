/**
 * `npm run db:seed`: adds the sample data in src/db/seed.ts to the database migrations
 * use (DIRECT_URL, else DATABASE_URL, from .env.local or the environment). Run
 * `npm run db:migrate` first.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { SAMPLE_EMAIL, seed } from "../src/db/seed";
import { isLocalDatabase, migrationUrl, withTls } from "../src/db/url";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The variables come from the environment.
}

const url = migrationUrl();
if (!url) {
  console.error("DATABASE_URL is not set: see .env.example and the README (Database).");
  process.exit(1);
}

// Sample data only ever goes into a database on this machine, and never in production: a
// fake person and an approved correction in the live database would reach real prompts.
// (A tunnel to the live database looks local: don't seed through one.)
if (process.env.NODE_ENV === "production") {
  console.error("Not seeding: NODE_ENV is production. Sample data is for development only.");
  process.exit(1);
}
if (!isLocalDatabase(url) && !process.argv.includes("--force")) {
  console.error(
    "Not seeding: the database isn't on this machine. Sample data is for a local " +
      "database only (on Supabase, run npm run db:migrate alone); pass --force if you " +
      "really mean it.",
  );
  process.exit(1);
}

const client = postgres(withTls(url), { prepare: false, max: 1 });
try {
  const added = await seed(drizzle(client, { schema }));
  console.info(
    `Seeded ${SAMPLE_EMAIL}: ${added.meals} saved meal(s) and ${added.corrections} ` +
      "correction(s) added (0 when they were already there).",
  );
} finally {
  await client.end();
}
