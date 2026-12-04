/**
 * Database URL rules shared by the app (index.ts), migrations (drizzle.config.ts) and the
 * seed. Relative imports only: drizzle-kit loads this outside Next's path aliases.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * A host as postgres.js reads it, without its port: "[::1]:5432" and "[::1]" are ::1, a
 * bare "::1" is itself (an IPv6 address, not a host and a port), "localhost:5432" is
 * localhost.
 */
function bare(host: string) {
  const h = host.trim().toLowerCase();
  const bracketed = h.match(/^\[(.*)\](?::\d+)?$/);
  if (bracketed) return bracketed[1];
  return h.split(":").length === 2 ? h.replace(/:\d*$/, "") : h;
}

/**
 * The hosts postgres.js would connect to, worked out its way: a `host=` in the query
 * wins, then the URL's own host, then the PGHOST variable. A path ("/var/run/...") is a
 * Unix socket. None at all: postgres.js's default, this machine.
 */
function targets(url: string): string[] {
  let hostname = "";
  let queryHost: string | null = null;
  try {
    const parsed = new URL(url);
    // postgres.js decodes the host: %2Fvar%2Frun%2Fpostgresql is a socket path.
    hostname = decode(parsed.hostname);
    queryHost = parsed.searchParams.get("host");
  } catch {
    // Node can't parse a URL with no host (postgres://user@/db?host=/socket); any other
    // unreadable URL (a raw "#" in the password, several hosts) counts as elsewhere.
    if (!/^postgres(?:ql)?:\/\/(?:[^@/]*@)?\//.test(url)) return ["(unreadable)"];
    const match = url.match(/[?&]host=([^&#]*)/);
    queryHost = match ? decode(match[1]) : null;
  }
  // As postgres.js: an empty value means "not given", so the next one counts.
  const hosts = queryHost || hostname || process.env.PGHOST || "";
  return hosts.split(",").filter((h) => h.trim());
}

/** Percent-decoding that never throws (postgres.js keeps a malformed value as it is). */
function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Whether every host the database could be reached on is this machine (docker compose,
 * a local Postgres, a Unix socket). Not a guarantee it isn't the live one: a tunnel to it
 * is "local" too.
 */
export function isLocalDatabase(url: string): boolean {
  return targets(url).every((h) => h.trim().startsWith("/") || LOCAL_HOSTS.has(bare(h)));
}

/**
 * The URL with TLS required for any database not on this machine: Supabase's connection
 * strings don't say so, and postgres.js would otherwise connect in plain text. Left as it
 * is when the URL or the environment already chooses (sslmode, ssl, sslrootcert, sslcert,
 * sslkey, PGSSLMODE, PGSSL): adding `require` would override that choice.
 *
 * `require` encrypts but doesn't check the server's certificate (postgres.js maps it to
 * rejectUnauthorized: false). To check it too, set `sslmode=verify-full` and Supabase's CA
 * certificate in the URL yourself.
 */
export function withTls(url: string): string {
  const chosen =
    /[?&](sslmode|ssl|sslrootcert|sslcert|sslkey)=/.test(url) ||
    process.env.PGSSLMODE ||
    process.env.PGSSL;
  if (!url || chosen || isLocalDatabase(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}sslmode=require`;
}

/** The URL migrations and the seed use: DIRECT_URL (not the pooler) when set. */
export const migrationUrl = () => process.env.DIRECT_URL || process.env.DATABASE_URL || "";
