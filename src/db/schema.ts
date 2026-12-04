import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { CURRENCY } from "@/lib/billing";
import type { Analysis } from "@/lib/schema";

/**
 * The database schema (ROO-21 · 14.1): Supabase Postgres through Drizzle. Each change is
 * a migration in drizzle/ (`npm run db:generate`), never an edit to an applied one, so
 * later tickets add their own tables and columns in their own migrations.
 *
 * Row Level Security is on for every table with no policies: Supabase's public Data API
 * (the anon key) can read nothing, and the app reaches the database only through its own
 * server connection (DATABASE_URL), which isn't bound by RLS.
 */

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Enum values come from src/lib/billing.ts (a test keeps the two in line).
export const planId = pgEnum("plan_id", ["free", "plus"]);
export const billingPeriod = pgEnum("billing_period", ["monthly", "yearly"]);
export const paymentProvider = pgEnum("payment_provider", ["stripe", "coingate"]);
export const correctionStatus = pgEnum("correction_status", ["pending", "approved"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "active",
  "past_due",
  "canceled",
  "expired",
]);
export const paymentKind = pgEnum("payment_kind", ["subscription", "pack"]);
export const paymentStatus = pgEnum("payment_status", [
  "pending",
  "succeeded",
  "failed",
  "refunded",
]);
export const creditReason = pgEnum("credit_reason", [
  "monthly_grant",
  "pack_purchase",
  "analysis",
  "refund",
  "expiry",
  "adjustment",
]);

/**
 * A person with an account. With Supabase Auth (sign-in, ROO-65), `id` is the auth
 * user's id: the sign-in ticket links them (auth.users isn't managed here). Emails are
 * unique whatever their case: look one up with `lower(email) = lower(...)` (byEmail), the
 * form that uses the index.
 */
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name"),
    plan: planId("plan").notNull().default("free"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`)],
).enableRLS();

/** A saved analysis (My meals): the result as the AI gave it, plus what the list shows. */
export const meals = pgTable(
  "meals",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    analysis: jsonb("analysis").$type<Analysis>().notNull(),
    /** Where the photo is in storage (ROO-24), or null for a meal described in words. */
    photoPath: text("photo_path"),
    /** The meal's name for the list, from the analysis. */
    name: text("name").notNull(),
    // Real numbers, as the AI gives them (it may say 312.5 kcal or a 7.5 score).
    caloriesLow: real("calories_low").notNull(),
    caloriesHigh: real("calories_high").notNull(),
    healthScore: real("health_score").notNull(),
    createdAt: createdAt(),
  },
  // Ascending: read backwards, it serves the newest-first list (ORDER BY created_at DESC).
  (t) => [index("meals_user_created").on(t.userId, t.createdAt)],
).enableRLS();

/** A corrected food name, waiting for an admin or approved (the live store since ROO-22). */
export const corrections = pgTable(
  "corrections",
  {
    id: id(),
    original: text("original").notNull(),
    corrected: text("corrected").notNull(),
    /** The meal's description from the answers, if any. */
    context: text("context").notNull().default(""),
    status: correctionStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
  },
  (t) => [index("corrections_status_created").on(t.status, t.createdAt)],
).enableRLS();

/** A link that shows one meal's result to anyone who has it, until it expires or is off. */
export const shareLinks = pgTable(
  "share_links",
  {
    id: id(),
    mealId: uuid("meal_id")
      .notNull()
      .references(() => meals.id, { onDelete: "cascade" }),
    /**
     * SHA-256 of the unguessable part of the URL (/s/<token>), never the token itself: a
     * leaked copy of the database can't open anyone's shared meal.
     */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("share_links_meal").on(t.mealId)],
).enableRLS();

/**
 * Every payment, kept for tax (six years) even after the account is deleted, so the
 * user is set to null then rather than the row going with it.
 */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    provider: paymentProvider("provider").notNull(),
    /** The provider's own id for the payment (a Stripe payment intent, a CoinGate order). */
    providerPaymentId: text("provider_payment_id").notNull(),
    kind: paymentKind("kind").notNull(),
    /** In cents, as in billing.ts. */
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default(CURRENCY),
    status: paymentStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payments_provider_id").on(t.provider, t.providerPaymentId),
    index("payments_user").on(t.userId),
  ],
).enableRLS();

/**
 * Credits in and out, one row per change, never edited: the balance is the sum of every
 * row (ROO-97 · 46.1). A grant (a monthly grant or a pack) is positive, spending negative.
 * An analysis costs one credit, so it draws from one grant: the one that lapses soonest,
 * then packs (which never lapse). Spend, refund and expiry rows name that grant
 * (grant_id), so what is left of a grant is its delta plus the rows pointing at it. When
 * it lapses (its expires_at), the ledger writes an `expiry` row taking off only that.
 */
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * What this change is, unique, so it is written once however often a webhook or job
     * is retried. The ledger tickets (ROO-97, ROO-98) fix the formats; each names the one
     * event it records, for example `grant:<user id>:<plan>:<YYYY-MM>` (a month's credits
     * on a plan, so an upgrade mid-month still gets its grant), `pack:<payment id>`,
     * `charge:<analysis run id>`, `refund:<provider refund id>`, `expiry:<grant id>`.
     */
    key: text("key").notNull().unique(),
    delta: integer("delta").notNull(),
    reason: creditReason("reason").notNull(),
    /** The analysis that spent it, if any. */
    mealId: uuid("meal_id").references(() => meals.id, { onDelete: "set null" }),
    /** The payment that bought it, if any. */
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    /**
     * For a spend, refund or expiry row: the grant (or pack) it draws from or returns to,
     * always one of the same person's (a foreign key on user and grant together).
     */
    grantId: bigint("grant_id", { mode: "number" }),
    /**
     * For a grant: when its unused credits lapse (plan credits roll over a month), and an
     * `expiry` row is written. Null: never (pack credits, and every non-grant row).
     */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("credit_ledger_user_created").on(t.userId, t.createdAt),
    // Foreign keys, indexed, or each delete they point from scans the ledger (and
    // "what is left of a grant" reads its rows by grant_id).
    index("credit_ledger_meal").on(t.mealId),
    index("credit_ledger_payment").on(t.paymentId),
    index("credit_ledger_grant").on(t.grantId, t.userId),
    // grant_id points at a row of the same person, never someone else's grant.
    unique("credit_ledger_user_row").on(t.userId, t.id),
    foreignKey({
      name: "credit_ledger_grant_same_user",
      columns: [t.userId, t.grantId],
      foreignColumns: [t.userId, t.id],
    }),
    // Only rows that draw from a grant or give back to one name it.
    check(
      "credit_ledger_grant_only_on_draws",
      sql`${t.grantId} is null or ${t.reason} in ('analysis', 'refund', 'expiry', 'adjustment')`,
    ),
  ],
).enableRLS();

/** The condition for a user by email, whatever its case (uses users_email_unique). */
export const byEmail = (email: string) => sql`lower(${users.email}) = lower(${email})`;

export type User = typeof users.$inferSelect;
export type Meal = typeof meals.$inferSelect;

/** A paid plan, as its provider reports it. */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: planId("plan").notNull(),
    period: billingPeriod("period").notNull(),
    provider: paymentProvider("provider").notNull(),
    /** The provider's id for it (a Stripe subscription; a CoinGate month has its order). */
    providerSubscriptionId: text("provider_subscription_id").notNull(),
    status: subscriptionStatus("status").notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("subscriptions_provider_id").on(t.provider, t.providerSubscriptionId),
    index("subscriptions_user").on(t.userId),
  ],
).enableRLS();

/**
 * Rate limits (ROO-23 · 14.3): one row per counted request, so a limit is a count over
 * the last hour or day, the same on every server and across restarts. `key` is the limit
 * and who it counts: "<route>:ip:<HMAC of the address>", "<route>:account:<id>",
 * "admin-fail:ip:<HMAC>", and the app-wide "ai-daily", "corrections-all" and
 * "admin-fail-all". Rows a day old are deleted (lib/rate-limit.ts).
 */
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    key: text("key").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [index("rate_limit_hits_key_at").on(t.key, t.at), index("rate_limit_hits_at").on(t.at)],
).enableRLS();

/**
 * AI cost records (ROO-124 · 31, moved here from data/ai-usage for ROO-9): one row per
 * Claude call, with its tokens and cost (lib/ai-usage.ts). `meal_id` is the browser's
 * random id for one run through the flow and `visitor` a short key salted per server
 * process, so neither leads back to a person. Rows are deleted after USAGE_KEEP_DAYS
 * (90, as the privacy policy says).
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    step: text("step", { enum: ["detect", "analyze"] }).notNull(),
    model: text("model").notNull(),
    attempts: integer("attempts").notNull(),
    billedAttempts: integer("billed_attempts").notNull(),
    stopReason: text("stop_reason"),
    mealId: text("meal_id"),
    visitor: text("visitor").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    maxAttemptOutputTokens: integer("max_attempt_output_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    /** US dollars; null when a model that answered has no price in lib/ai-usage.ts. */
    costUsd: doublePrecision("cost_usd"),
  },
  (t) => [index("ai_usage_at").on(t.at), index("ai_usage_meal_id").on(t.mealId)],
).enableRLS();
