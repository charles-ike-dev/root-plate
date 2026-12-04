/**
 * Database URL rules shared by the app (index.ts), migrations (drizzle.config.ts) and the
 * seed. Relative imports only: drizzle-kit loads this outside Next's path aliases.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Whether the database is on this machine (docker compose, a local Postgres, a Unix
 * socket). Not a guarantee it isn't the live one: a tunnel to it is "local" too.
 */
export function isLocalDatabase(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const socket = parsed.searchParams.get("host")?.startsWith("/");
    return LOCAL_HOSTS.has(host) || (!host && (socket ?? true));
  } catch {
    // Node can't parse a URL with no host; one that names a socket path is on this machine
    // (postgres://user@/db?host=/var/run/postgresql). Anything else: treated as elsewhere.
    return /^postgres(?:ql)?:\/\/(?:[^@/]*@)?\/[^?]*\?(?:[^#]*&)?host=\//.test(url);
  }
}

/**
 * The URL with TLS required for any database not on this machine: Supabase's connection
 * strings don't say so, and postgres.js would otherwise connect in plain text. A URL that
 * already sets sslmode keeps its own. Even one Node can't parse (a raw "#" in the
 * password, several hosts) gets it, as postgres.js still connects to those.
 *
 * `require` encrypts but doesn't check the server's certificate (postgres.js maps it to
 * rejectUnauthorized: false). To check it too, set `sslmode=verify-full` and Supabase's CA
 * certificate in the URL yourself.
 */
export function withTls(url: string): string {
  if (!url || isLocalDatabase(url) || /[?&]sslmode=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}sslmode=require`;
}

/** The URL migrations and the seed use: DIRECT_URL (not the pooler) when set. */
export const migrationUrl = () => process.env.DIRECT_URL || process.env.DATABASE_URL || "";
