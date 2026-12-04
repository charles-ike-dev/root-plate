import { mkdirSync } from "fs";
import path from "path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { withTls } from "@/db/url";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** A connection and how to close it, kept together so the right one is always closed. */
type Connection = { db: Db; close: () => Promise<void> };

// One connection per server process. `next dev` reloads modules on every edit, so it
// lives on globalThis there, or each reload would open another.
const cache = globalThis as { rootplateDb?: Promise<Connection> };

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
 *   only, and on a serverless host its files don't last (startup-checks refuses it).
 */
export async function db(): Promise<Db> {
  if (!cache.rootplateDb) {
    const pending = connect().catch((err) => {
      // Try again on the next call, unless a newer connection has taken its place.
      if (cache.rootplateDb === pending) cache.rootplateDb = undefined;
      // Marked, so callers know the database itself is unavailable (isConnectionError).
      throw Object.assign(new Error("Could not open the database.", { cause: err }), {
        code: "DB_CONNECT",
      });
    });
    cache.rootplateDb = pending;
  }
  return (await cache.rootplateDb).db;
}

async function connect(): Promise<Connection> {
  const url = databaseUrl();
  if (!url) {
    // The detail goes to the server log; routes answer with their own generic message.
    throw new Error("DATABASE_URL is not set: see .env.example and the README (Database).");
  }
  if (url.startsWith("pglite:")) {
    const where = url.slice("pglite:".length);
    // An empty path would put Postgres's files in the project folder itself.
    if (!where) throw new Error("DATABASE_URL=pglite: needs `memory` or a folder after it.");
    const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
      import("@electric-sql/pglite"),
      import("drizzle-orm/pglite"),
      import("drizzle-orm/pglite/migrator"),
    ]);
    // PGlite makes only its own folder: data/ may not exist yet on a fresh clone.
    const folder = where === "memory" ? undefined : path.resolve(where);
    if (folder) mkdirSync(path.dirname(folder), { recursive: true });
    const client = new PGlite(folder);
    const embedded = drizzle(client, { schema });
    try {
      await migrate(embedded, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    } catch (err) {
      // Closed before the next call tries again: never two open on one folder.
      await client.close().catch(() => {});
      throw err;
    }
    return { db: embedded as unknown as Db, close: () => client.close() };
  }
  const [{ default: postgres }, { drizzle }] = await Promise.all([
    import("postgres"),
    import("drizzle-orm/postgres-js"),
  ]);
  // A database that can't be reached fails in seconds, not postgres.js's default 30.
  // Idle connections close after 20 s and every one is renewed after 30 min, so a
  // serverless instance waking up never queries a socket the pooler has dropped.
  const client = postgres(withTls(url), {
    prepare: false,
    max: 5,
    connect_timeout: 5,
    idle_timeout: 20,
    max_lifetime: 30 * 60,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // postgres.js connects lazily: ask now, so a wrong or unreachable URL shows at once,
    // and give up after 5 s even when it connects but doesn't answer (a full pooler).
    await Promise.race([
      client`select 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("The database didn't answer in 5 s.")), 5000);
      }),
    ]);
  } catch (err) {
    await client.end({ timeout: 0 }).catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }
  return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.end() };
}

/** Closes the connection (scripts, so the process can end). The next db() reconnects. */
export async function closeDb() {
  const pending = cache.rootplateDb;
  cache.rootplateDb = undefined;
  // One still opening is waited for, then closed: always the one this call took away.
  const connection = await pending?.catch(() => null);
  await connection?.close();
}
