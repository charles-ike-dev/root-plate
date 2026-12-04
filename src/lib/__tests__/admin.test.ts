import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { rateLimitHits } from "@/db/schema";
import { adminOnly, isAdmin } from "@/lib/admin";

// Wrong-key counts live in this file's database (vitest.config.mts): empty for each test.
beforeEach(async () => {
  await (await db()).delete(rateLimitHits);
});

const req = (token?: string) =>
  new Request("http://test/api/corrections", {
    headers: token === undefined ? {} : { "x-admin-token": token },
  });

describe("isAdmin with ADMIN_TOKEN set", () => {
  it("accepts the right token", () => {
    vi.stubEnv("ADMIN_TOKEN", "correct-horse-battery-staple-and-more");
    expect(isAdmin(req("correct-horse-battery-staple-and-more"))).toBe(true);
  });

  it("rejects a wrong, partial or missing token", () => {
    vi.stubEnv("ADMIN_TOKEN", "correct-horse-battery-staple-and-more");
    expect(isAdmin(req("wrong"))).toBe(false);
    expect(isAdmin(req("correct-horse"))).toBe(false);
    expect(isAdmin(req())).toBe(false);
  });

  it("requires the token in development too", () => {
    vi.stubEnv("ADMIN_TOKEN", "secret-key-long-enough-for-the-rule!");
    vi.stubEnv("NODE_ENV", "development");
    expect(isAdmin(req())).toBe(false);
  });
});

describe("isAdmin without ADMIN_TOKEN", () => {
  it("denies everyone in production", () => {
    vi.stubEnv("ADMIN_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(isAdmin(req())).toBe(false);
    expect(isAdmin(req("anything"))).toBe(false);
  });

  it("allows admin actions in development", () => {
    vi.stubEnv("ADMIN_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(isAdmin(req())).toBe(true);
  });
});

describe("adminOnly", () => {
  it("returns a 401 for non-admins and null for admins", async () => {
    vi.stubEnv("ADMIN_TOKEN", "secret-key-long-enough-for-the-rule!");
    const denied = (await adminOnly(req("nope")))!;
    expect(denied.status).toBe(401);
    expect((await denied.json()).error).toBe("Admin key required.");
    expect(await adminOnly(req("secret-key-long-enough-for-the-rule!"))).toBeNull();
  });
});

describe("admin key rules", () => {
  it("needs at least 32 characters, and production needs a key", async () => {
    const { adminKeyProblem } = await import("@/lib/admin");
    vi.stubEnv("ADMIN_TOKEN", "0123456789abcdeffedcba987654321");
    expect(adminKeyProblem()).toMatch(/at least 32/);
    vi.stubEnv("ADMIN_TOKEN", "0123456789abcdeffedcba9876543210");
    expect(adminKeyProblem()).toBeNull();
    vi.stubEnv("ADMIN_TOKEN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(adminKeyProblem()).toMatch(/required in production/);
    vi.stubEnv("NODE_ENV", "development");
    expect(adminKeyProblem()).toBeNull();
  });

  it("never accepts a key that is too short, even when it matches", async () => {
    const { isAdmin } = await import("@/lib/admin");
    vi.stubEnv("ADMIN_TOKEN", "short-key");
    expect(isAdmin(req("short-key"))).toBe(false);
  });
});

describe("wrong admin keys", () => {
  // Restored even when an assertion fails, so fake time can't leak into other tests.
  afterEach(() => vi.useRealTimers());

  const KEY = "a-valid-admin-key-of-at-least-32-chars!";
  const from = (ip: string, token: string) =>
    new Request("http://test/api/corrections", {
      headers: { "x-forwarded-for": ip, "x-admin-token": token },
    });

  it("get a 429 after 10 from one address in any hour; the right key always works", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", KEY);
    const { adminOnly } = await import("@/lib/admin");
    for (let i = 0; i < 10; i++)
      expect((await adminOnly(from("9.9.9.9", "guess")))!.status).toBe(401);
    const blocked = (await adminOnly(from("9.9.9.9", "guess")))!;
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toMatch(/^[0-9]+$/);
    // Nobody can lock the admin out (the address can be faked until ROO-132).
    expect(await adminOnly(from("9.9.9.9", KEY))).toBeNull();
    // Another address isn't affected.
    expect((await adminOnly(from("8.8.8.8", "guess")))!.status).toBe(401);
  });

  it("don't count a missing key (the page asking for one), and unlock after the hour", async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("ADMIN_TOKEN", KEY);
    const { adminOnly } = await import("@/lib/admin");
    const noKey = new Request("http://test/api/corrections", {
      headers: { "x-forwarded-for": "7.7.7.7" },
    });
    for (let i = 0; i < 20; i++) expect((await adminOnly(noKey))!.status).toBe(401);
    expect(await adminOnly(from("7.7.7.7", KEY))).toBeNull();
    for (let i = 0; i < 10; i++) await adminOnly(from("7.7.7.7", "guess"));
    expect((await adminOnly(from("7.7.7.7", "guess")))!.status).toBe(429);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1000);
    expect((await adminOnly(from("7.7.7.7", "guess")))!.status).toBe(401);
  });
});

describe("a server key that is too short", () => {
  it("answers 503 and doesn't count against the visitor", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", "too-short");
    const { adminOnly } = await import("@/lib/admin");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const req = new Request("http://test", { headers: { "x-admin-token": "too-short" } });
    for (let i = 0; i < 12; i++) expect((await adminOnly(req))!.status).toBe(503);
  });
});

describe("a request with no address", () => {
  it("is counted like any address (one shared count), not let off", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", "a-valid-admin-key-of-at-least-32-chars!");
    const { adminOnly } = await import("@/lib/admin");
    // An empty header, or none: the same count. The literal "local" is just an address.
    const noAddress = (token: string) =>
      new Request("http://test/api/corrections", {
        headers: { "x-admin-token": token, "x-forwarded-for": "" },
      });
    for (let i = 0; i < 10; i++) expect((await adminOnly(noAddress("guess")))!.status).toBe(401);
    expect((await adminOnly(noAddress("guess")))!.status).toBe(429);
  });
});

describe("the configured key", () => {
  it("is trimmed, so a pasted space or newline doesn't stop the right key working", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", " a-valid-admin-key-of-at-least-32-chars!\n");
    const { adminKeyProblem, isAdmin } = await import("@/lib/admin");
    expect(adminKeyProblem()).toBeNull();
    expect(isAdmin(req("a-valid-admin-key-of-at-least-32-chars!"))).toBe(true);
  });

  it("doesn't count spaces toward the 32 characters", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", " ".repeat(20) + "short-key" + " ".repeat(20));
    const { adminKeyProblem } = await import("@/lib/admin");
    expect(adminKeyProblem()).toMatch(/at least 32/);
  });
});

describe("a key that is long but not random", () => {
  it("is refused", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", "a".repeat(40));
    const { adminKeyProblem } = await import("@/lib/admin");
    expect(adminKeyProblem()).toMatch(/random/);
    vi.stubEnv("ADMIN_TOKEN", "abcdefgh".repeat(4));
    expect(adminKeyProblem()).toMatch(/random/);
    vi.stubEnv("ADMIN_TOKEN", "abcdefghijklmnopq".repeat(2));
    expect(adminKeyProblem()).toMatch(/random/);
    vi.stubEnv("ADMIN_TOKEN", "0123456789abcdef".repeat(2) + "x");
    expect(adminKeyProblem()).toBeNull();
  });

  it("is refused when a browser can't send it (a pasted en dash)", async () => {
    vi.resetModules();
    vi.stubEnv("ADMIN_TOKEN", "0123456789abcdef–fedcba9876543210");
    const { adminKeyProblem } = await import("@/lib/admin");
    expect(adminKeyProblem()).toMatch(/printable ASCII/);
  });
});
