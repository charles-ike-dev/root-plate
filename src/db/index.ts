import path from "path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { withTls } from "@/db/url";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// One connection per server process. `next dev` reloads modules on every edit, so it
// lives on globalThis there, or each reload would open another.
const cache = globalThis as { rootplateDb?: Promise<Db> };

/** Where the database is: DATABASE_URL, or in development an embedded one in data/. */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  return process.env.NODE_ENV === "production" ? "" : "pglite:data/pglite";
}

/**
 * The database, connected on first use (so building works without one).
 *
 * - A postgres:// URL is Supabase or any Postgres. DATABASE_URL is Supabase's pooled
 *   connection (Transaction mode, port 6543), which can't keep prepared statements:
 *   hence `prepare: false`. TLS is required unless the database is on this machine.
 * - `pglite:memory` or `pglite:<folder>` is an embedded Postgres (PGlite) in this
 *   process, with the migrations in drizzle/ applied when it opens. Development uses
 *   `pglite:data/pglite` when DATABASE_URL isn't set, so the app runs with no setup;
 *   the tests and browser tests use `pglite:memory`. Never for production: one process
 *   only, and on a serverless host its files don't last.
 */
export function db(): Promise<Db> {
  cache.rootplateDb ??= connect().catch((err) => {
    cache.rootplateDb = undefined; // try again on the next call
    throw err;
  });
  return cache.rootplateDb;
}

async function connect(): Promise<Db> {
  const url = databaseUrl();
  if (!url) {
    // The detail goes to the server log; routes answer with their own generic message.
    throw new Error("DATABASE_URL is not set: see .env.example and the README (Database).");
  }
  if (url.startsWith("pglite:")) {
    const where = url.slice("pglite:".length);
    const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
      import("@electric-sql/pglite"),
      import("drizzle-orm/pglite"),
      import("drizzle-orm/pglite/migrator"),
    ]);
    const client = new PGlite(where === "memory" ? undefined : path.resolve(where));
    const embedded = drizzle(client, { schema });
    await migrate(embedded, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    return embedded as unknown as Db;
  }
  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);
  return drizzle(postgres(withTls(url), { prepare: false, max: 5 }), {
    schema,
  }) as unknown as Db;
}
