/**
 * Database URL rules shared by the app (index.ts), migrations (drizzle.config.ts) and the
 * seed. Relative imports only: drizzle-kit loads this outside Next's path aliases.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Whether the database is on this machine (docker compose, a local Postgres). */
export function isLocalDatabase(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false; // not a URL: never treated as local
  }
}

/**
 * The URL with TLS required for any database not on this machine: Supabase's connection
 * strings don't say so, and postgres.js would otherwise connect in plain text. A URL that
 * already sets sslmode keeps its own.
 */
export function withTls(url: string): string {
  if (!url || isLocalDatabase(url)) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("sslmode")) parsed.searchParams.set("sslmode", "require");
    return parsed.toString();
  } catch {
    return url;
  }
}

/** The URL migrations and the seed use: DIRECT_URL (not the pooler) when set. */
export const migrationUrl = () => process.env.DIRECT_URL || process.env.DATABASE_URL || "";
