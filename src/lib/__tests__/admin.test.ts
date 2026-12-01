import { describe, expect, it, vi } from "vitest";
import { adminOnly, isAdmin } from "@/lib/admin";

const req = (token?: string) =>
  new Request("http://test/api/corrections", {
    headers: token === undefined ? {} : { "x-admin-token": token },
  });

describe("isAdmin with ADMIN_TOKEN set", () => {
  it("accepts the right token", () => {
    vi.stubEnv("ADMIN_TOKEN", "correct-horse-battery-staple");
    expect(isAdmin(req("correct-horse-battery-staple"))).toBe(true);
  });

  it("rejects a wrong, partial or missing token", () => {
    vi.stubEnv("ADMIN_TOKEN", "correct-horse-battery-staple");
    expect(isAdmin(req("wrong"))).toBe(false);
    expect(isAdmin(req("correct-horse"))).toBe(false);
    expect(isAdmin(req())).toBe(false);
  });

  it("requires the token in development too", () => {
    vi.stubEnv("ADMIN_TOKEN", "secret");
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
    vi.stubEnv("ADMIN_TOKEN", "secret");
    const denied = adminOnly(req("nope"))!;
    expect(denied.status).toBe(401);
    expect((await denied.json()).error).toBe("Admin key required.");
    expect(adminOnly(req("secret"))).toBeNull();
  });
});
