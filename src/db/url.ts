import path from "path";

/**
 * Database URL rules shared by the app (index.ts), migrations (drizzle.config.ts) and the
 * seed.
 */

/**
 * This machine: localhost, all of 127.0.0.0/8 (also as ::ffff:127.x), ::1 and 0.0.0.0.
 * A database reached from inside a container (the compose service `db`,
 * host.docker.internal) isn't recognised: add `sslmode=disable` to that URL yourself.
 */
const isLoopback = (host: string) =>
  ["localhost", "::1", "0.0.0.0"].includes(host) || /^(?:::ffff:)?127(\.\d{1,3}){3}$/.test(host);

/** Percent-decoding that never throws (postgres.js keeps a malformed value as it is). */
function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** postgres.js's `split`: "h1:5432,[::1]:5433,::1" → its host names, ports dropped. */
function split(hosts: string, decoded = (s: string) => s) {
  return hosts
    .split(",")
    .filter(Boolean)
    .map((h) => {
      const m = h.match(/^\[([^\]]*)\](?::(\d*))?$/) || h.match(/^([^:]*)(?::(\d*))?$/);
      return decoded(m ? m[1] : h);
    });
}

/**
 * The hosts postgres.js would connect to, read the way its parseUrl and hosts() read
 * them (node_modules/postgres/src/index.js): the last `host=` in the query wins, then the
 * hosts after the URL's last "@", then the PGHOST variable, then localhost. A path
 * ("/var/run/...") is a Unix socket. Read by hand as it does, so a URL Node can't parse
 * (a raw "#" in the password, several hosts, no host) is read the same way.
 */
function targets(url: string): string[] {
  const rest = url.slice(url.indexOf("://") + 3);
  const end = rest.search(/[/?]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  const urlHosts = authority.slice(authority.lastIndexOf("@") + 1);
  let queryHost = "";
  try {
    const tail = new URL(`postgres://x${end === -1 ? "" : rest.slice(end)}`);
    queryHost = [...tail.searchParams].filter(([key]) => key === "host").at(-1)?.[1] ?? "";
  } catch {
    // An unreadable query names no host.
  }
  if (queryHost) return split(queryHost);
  if (split(urlHosts).some(Boolean)) return split(urlHosts, decode);
  return split(process.env.PGHOST || "localhost");
}

/**
 * Whether every host the database could be reached on is this machine (docker compose,
 * a local Postgres, a Unix socket). Not a guarantee it isn't the live one: a tunnel to it
 * is "local" too.
 */
export function isLocalDatabase(url: string): boolean {
  return targets(url).every((h) => h.startsWith("/") || isLoopback(h.toLowerCase()));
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

/**
 * Which database a URL names, safe to print or keep (never the password): user, host and
 * database name (Supabase's pooler host is shared by every project in a region, and the
 * user names the project), or an embedded one by its full folder.
 */
export function describeDatabase(url: string): string {
  if (url.startsWith("pglite:")) {
    const where = url.slice("pglite:".length);
    if (where === "memory") return "the embedded database in memory";
    // Windows paths ignore case, and shells disagree on the drive letter's ("e:" or "E:").
    const folder = path.resolve(where);
    return `the embedded database at ${process.platform === "win32" ? folder.toLowerCase() : folder}`;
  }
  const rest = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  // User and host come from the part before the path or query, as postgres.js reads it,
  // so an "@" in a query parameter can't be taken for the user's.
  const end = rest.search(/[/?]/);
  const authorityPart = end === -1 ? rest : rest.slice(0, end);
  const at = authorityPart.lastIndexOf("@");
  const user = at === -1 ? "" : authorityPart.slice(0, at).split(":")[0];
  const afterAt = rest.slice(at + 1);
  // Host names ignore case, and no port means Postgres's 5432: one name for one database.
  const authority = authorityPart.slice(at + 1).toLowerCase();
  const host = /:\d+$/.test(authority) ? authority : `${authority}:5432`;
  const name = afterAt.includes("/") ? afterAt.slice(afterAt.indexOf("/") + 1).split("?")[0] : "";
  // Supabase's older form names the project in the query instead: options=project=<ref>.
  const options = afterAt.match(/[?&]options=([^&#]*)/)?.[1];
  return (
    `the database ${user ? `${decode(user)}@` : ""}${host}/${decode(name)}` +
    (options ? ` (${decode(options)})` : "")
  );
}

/** The URL migrations and the seed use: DIRECT_URL (not the pooler) when set. */
export const migrationUrl = () => process.env.DIRECT_URL || process.env.DATABASE_URL || "";

/** Whether a URL is Supabase's Transaction pooler, which can't run migrations. */
export const isTransactionPooler = (url: string) => /:6543(?:[/?]|$)/.test(url);
