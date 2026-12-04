/**
 * `npm run db:seed`: adds the sample data in src/db/seed.ts to the database in
 * DATABASE_URL (from .env.local or the environment). Run `npm run db:migrate` first.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { SAMPLE_EMAIL, seed } from "../src/db/seed";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The variables come from the environment.
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set: see .env.example and the README (Database).");
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
try {
  await seed(drizzle(client, { schema }));
  console.info(`Seeded: ${SAMPLE_EMAIL} with a saved meal, and two corrections.`);
} finally {
  await client.end();
}
