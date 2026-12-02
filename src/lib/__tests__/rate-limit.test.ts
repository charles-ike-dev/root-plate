import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// rate-limit.ts reads its limits from the environment and keeps its counts in a
// module-level Map, so each test loads a fresh copy after setting the environment.
async function load(env: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.resetModules();
  return import("@/lib/rate-limit");
}

const req = (ip = "1.2.3.4") =>
  new Request("http://test/api", { headers: { "x-forwarded-for": ip } });

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("per-visitor hourly limit", () => {
  it("allows up to the limit, then answers 429 with a message", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "2" });
    expect(rateLimit(req(), "analyze")).toBeNull();
    expect(rateLimit(req(), "analyze")).toBeNull();
    const res = rateLimit(req(), "analyze")!;
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/limit/i);
  });

  it("counts each visitor separately", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    expect(rateLimit(req("2.2.2.2"), "analyze")).toBeNull();
    expect(rateLimit(req("1.1.1.1"), "analyze")?.status).toBe(429);
  });

  it("counts each route separately", async () => {
    const { rateLimit } = await load({
      RATE_LIMIT_ANALYZE_PER_HOUR: "1",
      RATE_LIMIT_DESCRIBE_PER_HOUR: "1",
    });
    expect(rateLimit(req(), "analyze")).toBeNull();
    expect(rateLimit(req(), "describe")).toBeNull();
  });

  it("sets Retry-After to the seconds until the oldest hit leaves the window", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    rateLimit(req(), "analyze");
    vi.advanceTimersByTime(20 * 60 * 1000);
    const res = rateLimit(req(), "analyze")!;
    expect(res.headers.get("Retry-After")).toBe(String(40 * 60));
    expect((await res.json()).error).toContain("40 minutes");
  });

  it("allows the visitor again once the hour has passed", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(rateLimit(req(), "analyze")).toBeNull();
    expect(rateLimit(req(), "analyze")?.status).toBe(429);
    vi.advanceTimersByTime(HOUR);
    expect(rateLimit(req(), "analyze")).toBeNull();
  });

  it("uses the defaults when the environment value is missing or invalid", async () => {
    const { LIMITS } = await load({
      RATE_LIMIT_DESCRIBE_PER_HOUR: "",
      RATE_LIMIT_ANALYZE_PER_HOUR: "-5",
      RATE_LIMIT_CORRECTIONS_PER_HOUR: "abc",
    });
    expect(LIMITS).toEqual({ describe: 30, analyze: 20, corrections: 20 });
  });
});

describe("daily limit for all AI calls", () => {
  it("blocks every visitor once all AI calls together reach the daily limit", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "3" });
    expect(rateLimit(req("1.1.1.1"), "describe")).toBeNull();
    expect(rateLimit(req("2.2.2.2"), "analyze")).toBeNull();
    expect(rateLimit(req("3.3.3.3"), "describe")).toBeNull();
    const res = rateLimit(req("4.4.4.4"), "analyze")!;
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/busy today/i);
  });

  it("does not count corrections, which make no AI call", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "1" });
    expect(rateLimit(req("1.1.1.1"), "corrections")).toBeNull();
    expect(rateLimit(req("2.2.2.2"), "corrections")).toBeNull();
    expect(rateLimit(req("3.3.3.3"), "analyze")).toBeNull();
  });

  it("resets after 24 hours", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "1" });
    expect(rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    expect(rateLimit(req("2.2.2.2"), "analyze")?.status).toBe(429);
    vi.advanceTimersByTime(24 * HOUR);
    expect(rateLimit(req("3.3.3.3"), "analyze")).toBeNull();
  });
});

describe("clientId", () => {
  // Current behaviour, which a visitor can spoof with a made-up header.
  // ROO-132 (17.1) changes this to the address the host guarantees.
  it("currently uses the first x-forwarded-for address, then x-real-ip, then one shared count", async () => {
    const { clientId } = await load();
    const h = (headers: Record<string, string>) => new Request("http://test", { headers });
    expect(clientId(h({ "x-forwarded-for": " 9.9.9.9 , 10.0.0.1" }))).toBe("9.9.9.9");
    expect(clientId(h({ "x-real-ip": "8.8.8.8" }))).toBe("8.8.8.8");
    expect(clientId(h({}))).toBe("unknown-address");
  });
});

describe("memory stays bounded without losing the counts that matter", () => {
  it("a flood of made-up addresses can't reset the daily AI budget or a lockout", async () => {
    const { rateLimit, adminLockout, recordAdminFailure, ADMIN_FAILURES_PER_HOUR } = await load({
      DAILY_AI_CALL_LIMIT: "1",
    });
    expect(rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    expect(rateLimit(req("2.2.2.2"), "analyze")?.status).toBe(429);
    for (let i = 0; i < ADMIN_FAILURES_PER_HOUR; i++) recordAdminFailure(req("6.6.6.6"));
    expect(adminLockout(req("6.6.6.6"))?.status).toBe(429);

    // More visitors than the cap keeps: the oldest visitors are dropped, nothing else.
    for (let i = 0; i < 10_050; i++) rateLimit(req(`10.0.${i >> 8}.${i & 255}`), "corrections");
    expect(rateLimit(req("3.3.3.3"), "analyze")?.status).toBe(429);
    expect(adminLockout(req("6.6.6.6"))?.status).toBe(429);
  });
});
