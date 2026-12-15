import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { asc } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { aiUsage, rateLimitHits, sessions, users, verifications } from "@/db/schema";

/* The routes the host uses (ROO-122): the hourly prune job and the health check. */

const ADMIN = "ops-tests-admin-key-0123456789abcdef";
const SECRET = "cron-secret-0123456789abcdef";
const DAY = 24 * 60 * 60 * 1000;

// The first import compiles the routes and their modules, slower than a test may take.
beforeAll(async () => {
  await import("@/app/api/cron/prune/route");
  await import("@/app/api/health/route");
}, 60_000);

let dir: string;
beforeEach(async () => {
  const database = await db(); // opened before cwd is faked (it finds drizzle/ from it)
  await database.delete(rateLimitHits);
  await database.delete(aiUsage);
  await database.delete(users); // and their sessions
  await database.delete(verifications);
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-ops-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("ADMIN_TOKEN", ADMIN);
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("VERCEL_ENV", "");
  vi.resetModules();
  // The health report is kept on globalThis (shared by every route's bundle).
  delete (globalThis as { __rootplateHealth?: unknown }).__rootplateHealth;
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(dir, { recursive: true, force: true });
});

const get = (url: string, headers: Record<string, string> = {}) =>
  new Request(`http://test${url}`, { headers });

describe("the hourly prune job", () => {
  const prune = async (headers?: Record<string, string>) => {
    const { GET } = await import("@/app/api/cron/prune/route");
    return GET(get("/api/cron/prune", headers));
  };
  const usageRow = (at: Date) => ({
    at,
    step: "analyze" as const,
    model: "claude-opus-5-5",
    attempts: 1,
    billedAttempts: 1,
    visitor: "v",
    inputTokens: 1,
    outputTokens: 1,
    maxAttemptOutputTokens: 1,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: 0.01,
  });

  it("deletes day-old rate limit hits and AI cost records past 90 days, nothing newer", async () => {
    const now = Date.now();
    const database = await db();
    await database.insert(rateLimitHits).values([
      { key: "analyze:ip:old", at: new Date(now - DAY - 60_000) },
      { key: "analyze:ip:new", at: new Date(now - 60_000) },
    ]);
    await database
      .insert(aiUsage)
      .values([usageRow(new Date(now - 91 * DAY)), usageRow(new Date(now - 89 * DAY))]);
    const res = await prune({ authorization: `Bearer ${SECRET}` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, failed: [], more: [] });
    const hits = await database.select({ key: rateLimitHits.key }).from(rateLimitHits);
    expect(hits).toEqual([{ key: "analyze:ip:new" }]);
    const kept = await database.select({ at: aiUsage.at }).from(aiUsage).orderBy(asc(aiUsage.at));
    expect(kept.map((r) => Math.round((now - r.at.getTime()) / DAY))).toEqual([89]);
  });

  it("deletes expired sessions and email links, nothing still valid", async () => {
    const now = Date.now();
    const database = await db();
    const [user] = await database
      .insert(users)
      .values({ email: "prune@example.com" })
      .returning({ id: users.id });
    await database.insert(sessions).values([
      { token: "old", userId: user.id, expiresAt: new Date(now - 60_000) },
      { token: "live", userId: user.id, expiresAt: new Date(now + DAY) },
    ]);
    await database.insert(verifications).values([
      { identifier: "reset", value: "old", expiresAt: new Date(now - 60_000) },
      { identifier: "reset", value: "live", expiresAt: new Date(now + DAY) },
    ]);
    const res = await prune({ authorization: `Bearer ${SECRET}` });
    expect(await res.json()).toEqual({ ok: true, failed: [], more: [] });
    expect(await database.select({ token: sessions.token }).from(sessions)).toEqual([
      { token: "live" },
    ]);
    expect(await database.select({ value: verifications.value }).from(verifications)).toEqual([
      { value: "live" },
    ]);
  });

  it("refuses anyone without the secret, before touching the database", async () => {
    await (
      await db()
    )
      .insert(rateLimitHits)
      .values({ key: "k", at: new Date(Date.now() - 2 * DAY) });
    const tries: Record<string, string>[] = [
      {},
      { authorization: "Bearer wrong" },
      { authorization: SECRET },
    ];
    for (const headers of tries) {
      expect((await prune(headers)).status).toBe(401);
    }
    expect(await (await db()).select().from(rateLimitHits)).toHaveLength(1);
  });

  it("stops at its deadline with old rows left, for the next run to finish", async () => {
    const old = new Date(Date.now() - 2 * DAY);
    const rows = Array.from({ length: 5001 }, (_, i) => ({ key: `k${i}`, at: old }));
    await (await db()).insert(rateLimitHits).values(rows);
    const { pruneOldHits } = await import("@/lib/rate-limit");
    expect(await pruneOldHits(0)).toBe(false); // one batch, then past the deadline
    expect(await (await db()).select().from(rateLimitHits)).toHaveLength(1);
    expect(await pruneOldHits()).toBe(true);
    expect(await (await db()).select().from(rateLimitHits)).toHaveLength(0);
  });

  it("refuses everyone without a usable secret, logged once, the same as a wrong one", async () => {
    vi.stubEnv("VERCEL_ENV", "production"); // where the job runs, and a problem is logged
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const secret of ["", "short", ` ${SECRET}`]) {
      vi.stubEnv("CRON_SECRET", secret);
      const res = await prune({ authorization: `Bearer ${secret}` });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Not allowed." });
    }
    expect(errors).toHaveBeenCalledTimes(1);
  });
});

describe("the health check", () => {
  const check = async (headers?: Record<string, string>) => {
    const { GET } = await import("@/app/api/health/route");
    return GET(get("/api/health", headers));
  };

  it("says ok when everything is set and the database answers", async () => {
    const res = await check();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("says only 'not ok' to the public, and why to the admin", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await check();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    const admin = await check({ "x-admin-token": ADMIN });
    expect(admin.status).toBe(503);
    expect(await admin.json()).toEqual({ ok: false, problems: ["ANTHROPIC_API_KEY is not set."] });
  });

  it("refuses a wrong admin key rather than show the problems", async () => {
    const res = await check({ "x-admin-token": "wrong" });
    expect(res.status).toBe(401);
    expect(JSON.stringify(await res.json())).not.toMatch(/problems/);
  });

  it("wants CRON_SECRET on Vercel's production only (previews run no cron jobs)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await check({ "x-admin-token": ADMIN })).status).toBe(200);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await check({ "x-admin-token": ADMIN })).status).toBe(200);
    vi.stubEnv("VERCEL_ENV", "production");
    const res = await check({ "x-admin-token": ADMIN }); // fresh: the admin's check
    expect(res.status).toBe(503);
    expect((await res.json()).problems).toEqual([expect.stringMatching(/^CRON_SECRET/)]);
  });

  it("reuses a public report for 30 s, so a flood is one database query", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    expect((await check()).status).toBe(200);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await check()).status).toBe(200); // the same report
    vi.setSystemTime(Date.now() + 31_000);
    expect((await check()).status).toBe(503);
  });

  it("shares one database query between checks, so a stalled database can't fill the pool", async () => {
    const limited = await import("@/db/limited");
    let answer = () => {};
    const stalled = vi
      .spyOn(limited, "limited")
      .mockImplementation(() => new Promise((go) => (answer = () => go(undefined as never))));
    vi.spyOn(limited, "within").mockImplementation((_ms, work) =>
      Promise.race([work(), Promise.reject(new Error("no answer"))]),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = await check({ "x-admin-token": ADMIN });
    expect((await first.json()).problems).toEqual([expect.stringMatching(/can't be reached/)]);
    const second = await check({ "x-admin-token": ADMIN });
    expect((await second.json()).problems).toEqual([expect.stringMatching(/can't be reached/)]);
    expect(stalled).toHaveBeenCalledTimes(1);
    answer(); // the first query finally answers: the next check runs one again
    await new Promise((go) => setTimeout(go, 0));
    vi.mocked(limited.within).mockRestore();
    stalled.mockRestore();
    expect((await check({ "x-admin-token": ADMIN })).status).toBe(200);
  });
});
