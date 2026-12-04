import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { rateLimitHits } from "@/db/schema";

// The counts live in this file's own Postgres in memory (vitest.config.mts), emptied
// before each test. rate-limit.ts reads its limits from the environment, so each test
// loads a fresh copy after setting it; a fresh copy is also a "restart".
async function load(env: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.resetModules();
  return import("@/lib/rate-limit");
}

const req = (ip = "1.2.3.4") =>
  new Request("http://test/api", { headers: { "x-forwarded-for": ip } });

const HOUR = 60 * 60 * 1000;

beforeEach(async () => {
  // Addresses are hashed with a key from the admin secret, as in production (without
  // one, each fresh copy would get its own key and the counts wouldn't carry over).
  vi.stubEnv("ADMIN_TOKEN", "rate-limit-tests-admin-key-0123456789");
  await (await db()).delete(rateLimitHits);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("per-visitor hourly limit", () => {
  it("allows up to the limit, then answers 429 with a message and the time it lifts", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "2" });
    expect(await rateLimit(req(), "analyze")).toBeNull();
    expect(await rateLimit(req(), "analyze")).toBeNull();
    const res = (await rateLimit(req(), "analyze"))!;
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toMatch(/limit/i);
    expect(body.retryAt).toBe("2026-06-01T13:00:00.000Z"); // the oldest hit, an hour on
  });

  it("holds across a restart and across servers: the counts are in the database", async () => {
    const first = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(await first.rateLimit(req(), "analyze")).toBeNull();
    const second = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" }); // a fresh server
    expect((await second.rateLimit(req(), "analyze"))?.status).toBe(429);
  });

  it("counts each visitor separately", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(await rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    expect(await rateLimit(req("2.2.2.2"), "analyze")).toBeNull();
    expect((await rateLimit(req("1.1.1.1"), "analyze"))?.status).toBe(429);
  });

  it("counts a signed-in person by account, wherever they are", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(await rateLimit(req("1.1.1.1"), "analyze", "user-1")).toBeNull();
    expect((await rateLimit(req("2.2.2.2"), "analyze", "user-1"))?.status).toBe(429);
  });

  it("counts each route separately", async () => {
    const { rateLimit } = await load({
      RATE_LIMIT_ANALYZE_PER_HOUR: "1",
      RATE_LIMIT_DESCRIBE_PER_HOUR: "1",
    });
    expect(await rateLimit(req(), "analyze")).toBeNull();
    expect(await rateLimit(req(), "describe")).toBeNull();
  });

  it("sets Retry-After to the seconds until the oldest hit leaves the window", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    await rateLimit(req(), "analyze");
    vi.advanceTimersByTime(20 * 60 * 1000);
    const res = (await rateLimit(req(), "analyze"))!;
    expect(res.headers.get("Retry-After")).toBe(String(40 * 60));
    expect((await res.json()).error).toContain("40 minutes");
  });

  it("says when a place really frees, even over the limit (a lowered limit, a burst)", async () => {
    const first = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "3" });
    for (const minute of [0, 10, 20]) {
      vi.setSystemTime(new Date(`2026-06-01T12:${String(minute).padStart(2, "0")}:00Z`));
      expect(await first.rateLimit(req(), "analyze")).toBeNull();
    }
    // The limit is lowered to 1 (a new deploy): 3 hits, so 2 must leave the window.
    const lowered = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    vi.setSystemTime(new Date("2026-06-01T12:30:00Z"));
    const res = (await lowered.rateLimit(req(), "analyze"))!;
    expect((await res.json()).retryAt).toBe("2026-06-01T13:20:00.000Z");
  });

  it("allows the visitor again once the hour has passed", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(await rateLimit(req(), "analyze")).toBeNull();
    expect((await rateLimit(req(), "analyze"))?.status).toBe(429);
    vi.advanceTimersByTime(HOUR);
    expect(await rateLimit(req(), "analyze")).toBeNull();
  });

  // PGlite runs one transaction at a time, so this checks the counting, not the lock that
  // keeps two connections apart on real Postgres (which only a real server can show).
  it("never lets two requests at once both take the last place", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "3" });
    const answers = await Promise.all(Array.from({ length: 6 }, () => rateLimit(req(), "analyze")));
    expect(answers.filter((a) => a === null)).toHaveLength(3);
  });

  it("uses the defaults when the environment value is missing or invalid", async () => {
    const { LIMITS } = await load({
      RATE_LIMIT_DESCRIBE_PER_HOUR: "",
      RATE_LIMIT_ANALYZE_PER_HOUR: "-5",
      RATE_LIMIT_CORRECTIONS_PER_HOUR: "abc",
    });
    expect(LIMITS).toEqual({ describe: 30, analyze: 20, corrections: 20 });
  });

  it("rounds a fractional limit down to a whole number", async () => {
    const { LIMITS } = await load({
      RATE_LIMIT_ANALYZE_PER_HOUR: "2.5",
      RATE_LIMIT_DESCRIBE_PER_HOUR: "0.5",
    });
    expect(LIMITS.analyze).toBe(2);
    expect(LIMITS.describe).toBe(1); // strict stays strict, never the looser default
  });
});

describe("daily limit for all AI calls", () => {
  it("blocks every visitor once all AI calls together reach the daily limit", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "3" });
    expect(await rateLimit(req("1.1.1.1"), "describe")).toBeNull();
    expect(await rateLimit(req("2.2.2.2"), "analyze")).toBeNull();
    expect(await rateLimit(req("3.3.3.3"), "describe")).toBeNull();
    const res = (await rateLimit(req("4.4.4.4"), "analyze"))!;
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/busy today/i);
  });

  it("does not count corrections, which make no AI call", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "1" });
    expect(await rateLimit(req("1.1.1.1"), "corrections")).toBeNull();
    expect(await rateLimit(req("2.2.2.2"), "corrections")).toBeNull();
    expect(await rateLimit(req("3.3.3.3"), "analyze")).toBeNull();
  });

  it("resets after 24 hours", async () => {
    const { rateLimit } = await load({ DAILY_AI_CALL_LIMIT: "1" });
    expect(await rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    expect((await rateLimit(req("2.2.2.2"), "analyze"))?.status).toBe(429);
    vi.advanceTimersByTime(24 * HOUR);
    expect(await rateLimit(req("3.3.3.3"), "analyze")).toBeNull();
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

describe("keys", () => {
  it("can't be used to spend someone's account limit through a made-up address", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    expect(await rateLimit(req("account:user-1"), "analyze")).toBeNull();
    expect(await rateLimit(req("1.1.1.1"), "analyze", "user-1")).toBeNull(); // its own count
  });

  it("take an address of any length (it's hashed), never failing the database", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
    const huge = "9".repeat(5000);
    expect(await rateLimit(req(huge), "analyze")).toBeNull();
    expect((await rateLimit(req(huge), "analyze"))?.status).toBe(429);
  });
});

describe("one limit refusing", () => {
  it("never uses up a place in another (a busy day doesn't eat a visitor's hour)", async () => {
    const { rateLimit } = await load({
      DAILY_AI_CALL_LIMIT: "1",
      RATE_LIMIT_ANALYZE_PER_HOUR: "2",
    });
    expect(await rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
    for (let i = 0; i < 3; i++) {
      expect((await rateLimit(req("2.2.2.2"), "analyze"))?.status).toBe(429); // busy today
    }
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    // 2.2.2.2's three refusals took none of its two places for the hour.
    expect(await rateLimit(req("2.2.2.2"), "analyze")).toBeNull();
  });
});

describe("app-wide caps where there's no AI budget", () => {
  it("bound corrections from every address together, so made-up ones can't add rows forever", async () => {
    const { rateLimit } = await load({ RATE_LIMIT_ALL_CORRECTIONS_PER_HOUR: "2" });
    expect(await rateLimit(req("1.1.1.1"), "corrections")).toBeNull();
    expect(await rateLimit(req("2.2.2.2"), "corrections")).toBeNull();
    const res = (await rateLimit(req("3.3.3.3"), "corrections"))!;
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/lots of corrections/i);
  });
});

describe("wrong admin keys", () => {
  it("are checked and counted in one step, so a burst at once can't slip under the limit", async () => {
    const { countWrongAdminKey, ADMIN_FAILURES_PER_HOUR } = await load();
    const answers = await Promise.all(
      Array.from({ length: ADMIN_FAILURES_PER_HOUR + 5 }, () => countWrongAdminKey(req("6.6.6.6"))),
    );
    expect(answers.filter((a) => a === null)).toHaveLength(ADMIN_FAILURES_PER_HOUR);
  });
});

describe("when the database can't be reached", () => {
  // A refused connection stands in for an unreachable database: the limits move to memory.
  async function withoutDatabase(run: () => Promise<void>) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await closeDb();
    vi.stubEnv("DATABASE_URL", "postgres://u:p@127.0.0.1:9/nowhere");
    try {
      await run();
    } finally {
      await closeDb();
      vi.stubEnv("DATABASE_URL", "pglite:memory"); // a fresh, empty one for the next tests
    }
  }

  it("still holds the limits, in memory", async () => {
    await withoutDatabase(async () => {
      const { rateLimit } = await load({ RATE_LIMIT_ANALYZE_PER_HOUR: "1" });
      expect(await rateLimit(req(), "analyze")).toBeNull();
      expect((await rateLimit(req(), "analyze"))?.status).toBe(429);
    });
  });

  it("keeps memory bounded without losing the daily AI budget or a lockout", async () => {
    await withoutDatabase(async () => {
      const { rateLimit, countWrongAdminKey, ADMIN_FAILURES_PER_HOUR } = await load({
        DAILY_AI_CALL_LIMIT: "10", // a tenth in memory: 1
        RATE_LIMIT_ALL_CORRECTIONS_PER_HOUR: "1000000", // so the loop below reaches the cap
      });
      expect(await rateLimit(req("1.1.1.1"), "analyze")).toBeNull();
      expect((await rateLimit(req("2.2.2.2"), "analyze"))?.status).toBe(429);
      for (let i = 0; i < ADMIN_FAILURES_PER_HOUR; i++) await countWrongAdminKey(req("6.6.6.6"));
      expect((await countWrongAdminKey(req("6.6.6.6")))?.status).toBe(429);

      // More visitors than the cap keeps: the oldest visitors are dropped, nothing else.
      for (let i = 0; i < 10_050; i++) {
        await rateLimit(req(`10.0.${i >> 8}.${i & 255}`), "corrections");
      }
      expect((await rateLimit(req("3.3.3.3"), "analyze"))?.status).toBe(429);
      expect((await countWrongAdminKey(req("6.6.6.6")))?.status).toBe(429);
    });
  });
});
