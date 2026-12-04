import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDatabase } from "@/lib/startup-checks";

describe("the database check at startup", () => {
  let exit: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "");
  });

  const start = (env: { NODE_ENV: string; DATABASE_URL: string; allow?: string }) => {
    vi.stubEnv("NODE_ENV", env.NODE_ENV);
    vi.stubEnv("DATABASE_URL", env.DATABASE_URL);
    if (env.allow) vi.stubEnv("ALLOW_EMBEDDED_DATABASE", env.allow);
    checkDatabase();
    return exit.mock.calls.length > 0;
  };

  it("stops production without a database", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "" })).toBe(true);
  });

  it("stops production on an embedded database, unless the browser tests allow it", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "pglite:data/pglite" })).toBe(true);
    exit.mockClear();
    expect(start({ NODE_ENV: "production", DATABASE_URL: "pglite:memory", allow: "1" })).toBe(
      false,
    );
  });

  it("lets production start on Postgres, and development on anything", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "postgres://u@db.example/x" })).toBe(
      false,
    );
    expect(start({ NODE_ENV: "development", DATABASE_URL: "" })).toBe(false); // data/pglite
  });
});
