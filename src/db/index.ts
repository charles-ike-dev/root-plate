import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { withTls } from "@/db/url";

export type Db = PostgresJsDatabase<typeof schema>;

// One client per server process. `next dev` reloads modules on every edit, so it lives on
// globalThis there, or each reload would open more connections.
const cache = globalThis as { rootplateDb?: Db };

/**
 * The database, connected on first use (so building or running without a database works
 * until something needs one). DATABASE_URL is Supabase's pooled connection (Transaction
 * mode, port 6543), which can't keep prepared statements: hence `prepare: false`.
 */
export function db(): Db {
  if (cache.rootplateDb) return cache.rootplateDb;
  const url = process.env.DATABASE_URL;
  if (!url) {
    // The detail goes to the server log; routes answer with their own generic message.
    throw new Error("DATABASE_URL is not set: see .env.example and the README (Database).");
  }
  const client = postgres(withTls(url), { prepare: false, max: 5 });
  cache.rootplateDb = drizzle(client, { schema });
  return cache.rootplateDb;
}
