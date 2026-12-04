import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeDatabase, isLocalDatabase, withTls } from "@/db/url";

describe("database URLs", () => {
  const supabase = "postgres://user:pw@aws-0-eu-west-2.pooler.supabase.com:6543/postgres";

  // The developer's own PG* settings (for psql) mustn't change these answers.
  beforeEach(() => {
    for (const name of ["PGHOST", "PGSSLMODE", "PGSSL"]) vi.stubEnv(name, "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reads hosts as postgres.js does, URLs Node can't parse included", () => {
    // The last host= wins in postgres.js.
    const repeated =
      "postgres://u:p@db.abc.supabase.co/postgres?host=localhost&host=db.abc.supabase.co";
    expect(isLocalDatabase(repeated)).toBe(false);
    expect(isLocalDatabase("postgres://postgres:pa#ss@localhost:5432/rootplate")).toBe(true);
    expect(isLocalDatabase("postgres://p@localhost:5432,localhost:5433/db")).toBe(true);
    expect(isLocalDatabase("postgres://p@127.0.0.2:5432/db")).toBe(true);
    expect(isLocalDatabase("postgres://p@0.0.0.0:5432/db")).toBe(true);
    expect(isLocalDatabase("postgres://p@[::ffff:127.0.0.1]:5432/db")).toBe(true);
    expect(isLocalDatabase("postgres://postgres:pa#ss@db.abc.supabase.co:5432/postgres")).toBe(
      false,
    );
  });

  it("knows a database on this machine from one elsewhere", () => {
    expect(isLocalDatabase("postgres://postgres:postgres@localhost:5432/rootplate")).toBe(true);
    expect(isLocalDatabase("postgres://p@127.0.0.1/db")).toBe(true);
    expect(isLocalDatabase("postgres://p@[::1]:5432/db")).toBe(true);
    expect(isLocalDatabase("postgres://p@LOCALHOST:5432/db")).toBe(true);
    expect(isLocalDatabase("postgres://u@/rootplate?host=/var/run/postgresql")).toBe(true);
    expect(isLocalDatabase("postgres://u@/rootplate?host=::1")).toBe(true);
    expect(isLocalDatabase("postgres://u@%2Fvar%2Frun%2Fpostgresql/rootplate")).toBe(true);
    // An empty host= isn't one: the URL's own (remote) host counts, as in postgres.js.
    expect(isLocalDatabase(`${supabase}?host=`)).toBe(false);
    expect(() => withTls("postgres://u@/db?host=%2")).not.toThrow();
    expect(isLocalDatabase("postgres://u@/rootplate?host=[::1]:5432")).toBe(true);
    expect(isLocalDatabase(supabase)).toBe(false);
    expect(isLocalDatabase("not a url")).toBe(false);
  });

  it("finds the host as postgres.js would: ?host= first, then the URL, then PGHOST", () => {
    const remote = "db.abc.supabase.co";
    expect(isLocalDatabase(`postgres://p:pw@localhost/postgres?host=${remote}`)).toBe(false);
    expect(isLocalDatabase("postgres://p@localhost:5432,db.abc.supabase.co:5432/db")).toBe(false);
    vi.stubEnv("PGHOST", remote);
    expect(isLocalDatabase("postgres://u@/rootplate")).toBe(false);
    expect(isLocalDatabase("postgres://u@localhost/rootplate")).toBe(true);
  });

  it("never overrides a TLS choice the URL or the environment already made", () => {
    const strict = "postgres://u:p@db.x.supabase.co:5432/postgres?ssl=verify-full";
    expect(withTls(strict)).toBe(strict);
    for (const name of ["PGSSLMODE", "PGSSL"]) {
      vi.stubEnv(name, "verify-full");
      expect(withTls(supabase), name).toBe(supabase);
      vi.stubEnv(name, "");
    }
  });

  it("requires TLS even for a URL Node can't parse, which postgres.js still connects to", () => {
    const rawHash = "postgres://postgres.abc:pa#ss@aws-0.pooler.supabase.com:6543/postgres";
    expect(withTls(rawHash)).toBe(`${rawHash}?sslmode=require`);
    expect(withTls("postgres://u:p@h1:5432,h2:5432/db?x=1")).toBe(
      "postgres://u:p@h1:5432,h2:5432/db?x=1&sslmode=require",
    );
  });

  it("names a database by user, host and name, never the password", () => {
    const a = "postgres://postgres.projA:se@cret@aws-0-eu-west-2.pooler.supabase.com:6543/postgres";
    const b = "postgres://postgres.projB:other@aws-0-eu-west-2.pooler.supabase.com:6543/postgres";
    expect(describeDatabase(a)).toBe(
      "the database postgres.projA@aws-0-eu-west-2.pooler.supabase.com:6543/postgres",
    );
    expect(describeDatabase(a)).not.toContain("cret");
    expect(describeDatabase(a)).not.toBe(describeDatabase(b)); // two projects, one pooler
    // Supabase's older form, the project in the query.
    const older = "postgres://postgres:pw@pooler.supabase.com:6543/postgres?options=project%3DA";
    expect(describeDatabase(older)).not.toBe(describeDatabase(older.replace("%3DA", "%3DB")));
    // One folder, however it's written.
    expect(describeDatabase("pglite:data/pglite")).toBe(describeDatabase("pglite:./data/pglite/"));
    // An "@" in the query isn't the user's.
    expect(describeDatabase("postgres://u:pw@db1.example:5432/app?application_name=ops@team")).toBe(
      "the database u@db1.example:5432/app",
    );
    // One server, however its host and port are written.
    expect(describeDatabase("postgres://u@LocalHost/db")).toBe(
      describeDatabase("postgres://u@localhost:5432/db"),
    );
  });

  it("requires TLS for any database elsewhere, unless the URL says otherwise", () => {
    expect(new URL(withTls(supabase)).searchParams.get("sslmode")).toBe("require");
    expect(withTls(`${supabase}?sslmode=verify-full`)).toBe(`${supabase}?sslmode=verify-full`);
    const local = "postgres://postgres:postgres@localhost:5432/rootplate";
    expect(withTls(local)).toBe(local);
    expect(withTls("")).toBe("");
  });
});
