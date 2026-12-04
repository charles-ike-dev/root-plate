import { describe, expect, it, vi } from "vitest";
import { isLocalDatabase, withTls } from "@/db/url";

describe("database URLs", () => {
  const supabase = "postgres://user:pw@aws-0-eu-west-2.pooler.supabase.com:6543/postgres";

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
    try {
      expect(isLocalDatabase("postgres://u@/rootplate")).toBe(false);
      expect(isLocalDatabase("postgres://u@localhost/rootplate")).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("never overrides a TLS choice the URL or the environment already made", () => {
    const strict = "postgres://u:p@db.x.supabase.co:5432/postgres?ssl=verify-full";
    expect(withTls(strict)).toBe(strict);
    for (const name of ["PGSSLMODE", "PGSSL"]) {
      vi.stubEnv(name, "verify-full");
      try {
        expect(withTls(supabase), name).toBe(supabase);
      } finally {
        vi.unstubAllEnvs();
      }
    }
  });

  it("requires TLS even for a URL Node can't parse, which postgres.js still connects to", () => {
    const rawHash = "postgres://postgres.abc:pa#ss@aws-0.pooler.supabase.com:6543/postgres";
    expect(withTls(rawHash)).toBe(`${rawHash}?sslmode=require`);
    expect(withTls("postgres://u:p@h1:5432,h2:5432/db?x=1")).toBe(
      "postgres://u:p@h1:5432,h2:5432/db?x=1&sslmode=require",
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
