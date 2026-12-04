import path from "path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { withTls } from "@/db/url";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// One connection per server process. `next dev` reloads modules on every edit, so it
// lives on globalThis there, or each reload would open another.
const cache = globalThis as {
  rootplateDb?: Promise<Db>;
  rootplateDbClose?: () => Promise<void>;
};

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
  if (!cache.rootplateDb) {
    const pending: Promise<Db> = connect().catch((err) => {
      // Try again on the next call, unless a newer connection has taken its place.
      if (cache.rootplateDb === pending) cache.rootplateDb = undefined;
      throw err;
    });
    cache.rootplateDb = pending;
  }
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
    try {
      await migrate(embedded, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    } catch (err) {
      // Closed before the next call tries again: never two open on one folder.
      await client.close().catch(() => {});
      throw err;
    }
    cache.rootplateDbClose = () => client.close();
    return embedded as unknown as Db;
  }
  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);
  // A database that can't be reached fails in seconds, not postgres.js's default 30.
  const client = postgres(withTls(url), { prepare: false, max: 5, connect_timeout: 5 });
  cache.rootplateDbClose = () => client.end();
  return drizzle(client, { schema }) as unknown as Db;
}

/** Closes the connection (scripts, so the process can end). The next db() reconnects. */
export async function closeDb() {
  const pending = cache.rootplateDb;
  cache.rootplateDb = undefined;
  // One still opening is waited for, so it's closed too rather than left open.
  await pending?.catch(() => {});
  const close = cache.rootplateDbClose;
  cache.rootplateDbClose = undefined;
  await close?.();
}
