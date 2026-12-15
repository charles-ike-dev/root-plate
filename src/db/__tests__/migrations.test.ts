import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { eq, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLANS, PROVIDERS, PURCHASES } from "@/lib/billing";
import * as schema from "@/db/schema";
import { SAMPLE_EMAIL, seed } from "@/db/seed";

// The real migrations in drizzle/, applied to an empty Postgres running in this process
// (PGlite), so `npm run db:migrate` is checked without a database server or a URL.
describe("database migrations", () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "drizzle" });
  }, 60_000);

  afterAll(() => client.close());

  const names = async (query: string) =>
    (await client.query<{ name: string }>(query)).rows.map((r) => r.name);

  it("build every table from an empty database, all with Row Level Security on", async () => {
    const expected = [
      "accounts",
      "ai_usage",
      "corrections",
      "credit_ledger",
      "meals",
      "payments",
      "rate_limit_hits",
      "sessions",
      "share_links",
      "subscriptions",
      "users",
      "verifications",
    ];
    expect(
      await names(
        "select table_name as name from information_schema.tables where table_schema = 'public' order by 1",
      ),
    ).toEqual(expected);
    expect(
      await names(
        "select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity order by 1",
      ),
    ).toEqual(expected);
  });

  it("matches the schema in code: no change is left without its migration", async () => {
    // What `npm run db:generate` would write now, from the last migration's snapshot to
    // schema.ts: anything (a type, null, default, index, key or enum value) means a
    // schema change without its migration.
    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
      entries: { idx: number }[];
    };
    const last = String(journal.entries.at(-1)!.idx).padStart(4, "0");
    const snapshot = JSON.parse(readFileSync(`drizzle/meta/${last}_snapshot.json`, "utf8"));
    const pending = await generateMigration(snapshot, generateDrizzleJson({ ...schema }));
    expect(pending, "Run npm run db:generate and commit drizzle/").toEqual([]);
    expect(Object.values(schema).filter((v) => is(v, PgTable))).toHaveLength(12);
  });

  it("deletes a person's meals with the account, and keeps their payments", async () => {
    const [user] = await db
      .insert(schema.users)
      .values({ email: "Sample@Example.com" })
      .returning();
    // One account per address, whatever its case.
    await expect(db.insert(schema.users).values({ email: "sample@example.com" })).rejects.toThrow();
    const analysis = { notFood: false } as schema.Meal["analysis"];
    await db.insert(schema.meals).values({
      userId: user.id,
      analysis,
      name: "Harira",
      caloriesLow: 280,
      caloriesHigh: 360,
      healthScore: 8,
    });
    const [payment] = await db
      .insert(schema.payments)
      .values({
        userId: user.id,
        provider: "stripe",
        providerPaymentId: "pi_1",
        kind: "pack",
        amount: 299,
      })
      .returning();

    await db.delete(schema.users).where(eq(schema.users.id, user.id));
    expect(await db.select().from(schema.meals)).toEqual([]);
    const [kept] = await db.select().from(schema.payments);
    expect(kept).toMatchObject({ id: payment.id, userId: null, amount: 299 });
  });

  it("seeds sample data once, however often the seed runs", async () => {
    expect(await seed(db)).toEqual({ meals: 1, corrections: 2 });
    expect(await seed(db)).toEqual({ meals: 0, corrections: 0 }); // nothing twice
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, SAMPLE_EMAIL));
    const meals = await db.select().from(schema.meals).where(eq(schema.meals.userId, user.id));
    expect(meals).toHaveLength(1);
    expect(meals[0].analysis.foods[0].name).toBe("Harira"); // the JSON comes back whole
    expect(await db.select().from(schema.corrections)).toHaveLength(2);
  });

  it("writes each credit change once, however often it's retried", async () => {
    const [user] = await db
      .insert(schema.users)
      .values({ email: "ledger@example.com" })
      .returning();
    const [payment] = await db
      .insert(schema.payments)
      .values({
        userId: user.id,
        provider: "stripe",
        providerPaymentId: "pi_2",
        kind: "pack",
        amount: 299,
      })
      .returning();
    const pack = {
      key: `pack:${payment.id}`,
      userId: user.id,
      delta: 20,
      reason: "pack_purchase" as const,
      paymentId: payment.id,
    };
    await db.insert(schema.creditLedger).values(pack);
    await expect(db.insert(schema.creditLedger).values(pack)).rejects.toThrow();

    // A monthly grant (a renewal webhook delivered twice) and its expiry (a job retried).
    const monthly = {
      key: `grant:${user.id}:plus:2026-12`,
      userId: user.id,
      delta: 5,
      reason: "monthly_grant" as const,
      expiresAt: new Date(),
    };
    const [grant] = await db.insert(schema.creditLedger).values(monthly).returning();
    await expect(db.insert(schema.creditLedger).values(monthly)).rejects.toThrow();
    const expiry = {
      key: `expiry:${grant.id}`,
      userId: user.id,
      delta: -2,
      reason: "expiry" as const,
      grantId: grant.id,
    };
    await db.insert(schema.creditLedger).values(expiry);
    await expect(db.insert(schema.creditLedger).values(expiry)).rejects.toThrow();
    const rows = await db.select().from(schema.creditLedger);
    expect(rows.reduce((sum, r) => sum + r.delta, 0)).toBe(23); // 20 + 5 - 2, once each

    // A row can only draw from the same person's grant, and only a draw names one.
    const [other] = await db
      .insert(schema.users)
      .values({ email: "other@example.com" })
      .returning();
    await expect(
      db.insert(schema.creditLedger).values({
        key: "charge:someone-else",
        userId: other.id,
        delta: -1,
        reason: "analysis",
        grantId: grant.id,
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(schema.creditLedger).values({
        key: "grant:pointing",
        userId: user.id,
        delta: 5,
        reason: "monthly_grant",
        grantId: grant.id,
      }),
    ).rejects.toThrow();
  });

  it("stores the AI's numbers as they come, fractions too", async () => {
    const [user] = await db.insert(schema.users).values({ email: "real@example.com" }).returning();
    const [meal] = await db
      .insert(schema.meals)
      .values({
        userId: user.id,
        analysis: { notFood: false } as schema.Meal["analysis"],
        name: "Soup",
        caloriesLow: 312.5,
        caloriesHigh: 410,
        healthScore: 7.5,
      })
      .returning();
    expect([meal.caloriesLow, meal.healthScore]).toEqual([312.5, 7.5]);
  });

  it("uses billing.ts's plans, periods and providers", () => {
    const periods = new Set(Object.values(PURCHASES).flat());
    periods.delete("pack");
    expect([...schema.billingPeriod.enumValues].sort()).toEqual([...periods].sort());
    expect([...schema.planId.enumValues].sort()).toEqual(Object.keys(PLANS).sort());
    expect([...schema.paymentProvider.enumValues].sort()).toEqual(
      [...new Set(Object.values(PROVIDERS))].sort(),
    );
  });
});
