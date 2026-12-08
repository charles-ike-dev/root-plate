import { createHash, randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { after } from "next/server";
import { isConnectionError, isTimeoutError, limited } from "@/db/limited";
import { aiUsage } from "@/db/schema";
import type { AiStep } from "./ai-models";

/**
 * Token usage and cost of every AI call (ROO-124 · 31), so the cost of one analysis
 * (a meal: its photo look and its analyses) can be looked up and averaged.
 *
 * Each call is one row in the database's ai_usage table (kept USAGE_KEEP_DAYS; ROO-9
 * moved it there from local files, which serverless hosts don't keep) and one "[ai]"
 * line in the server log.
 */

/** US dollars per million tokens, first-party Claude API rates (5-minute cache writes). */
type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };

// From Anthropic's price list; check it again when adding a model or before quoting
// figures. Haiku 5.5's rate is for prompts up to 100K tokens (ours are far smaller).
// Older models are here because the refusal fallback can answer with them, or a step
// can be set to one.
const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheWrite: 10, cacheRead: 0.2 },
  "claude-mythos-5-2": { input: 8, output: 40, cacheWrite: 10, cacheRead: 0.2 },
  "claude-fable-5-1": { input: 10, output: 50, cacheWrite: 12.5, cacheRead: 0.25 },
  "claude-mythos-5-1": { input: 10, output: 50, cacheWrite: 12.5, cacheRead: 0.25 },
  "claude-fable-5": { input: 10, output: 50, cacheWrite: 12.5, cacheRead: 1 },
  "claude-mythos-5": { input: 10, output: 50, cacheWrite: 12.5, cacheRead: 1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-opus-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2 },
  "claude-opus-4-8": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-7": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-6": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
};

/**
 * Refusal categories billed when the decline comes before any output (Anthropic's
 * "How refusals are billed"; the list may change). A decline before any output in any
 * other category, or with no category, isn't billed. One mid-answer always is.
 */
const BILLED_BEFORE_OUTPUT = new Set(["bio", "frontier_llm", "reasoning_extraction"]);

/** The token counts of one attempt, as the API reports them. */
export type Tokens = {
  input_tokens: number | null;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/** What recordUsage needs from a response (a BetaMessage fits). */
export type Billed = {
  model: string;
  usage: Tokens & { iterations?: ((Tokens & { model?: string | null }) | object)[] | null };
  content?: readonly ({ type: string; trigger?: { category?: string | null } } | object)[];
  stop_reason?: string | null;
  stop_details?: { category?: string | null } | null;
};

export type UsageRecord = {
  at: string;
  step: AiStep;
  /** The model that answered (a refusal fallback can differ from the one asked). */
  model: string;
  /** Attempts that ran: more than 1 when a model declined and a fallback answered. */
  attempts: number;
  /** Attempts billed (0 when the only attempt declined before any output, unbilled). */
  billedAttempts?: number;
  /** Why the answer ended ("end_turn" for a usable one, "refusal", "max_tokens"). */
  stopReason?: string | null;
  /** The meal (one run through the flow) the call belongs to, when the browser sent it. */
  mealId: string | null;
  /** A pseudonymous visitor key (see visitorKey), until people sign in. */
  visitor: string;
  /** Billed tokens (an unbilled decline's are left out). */
  inputTokens: number;
  outputTokens: number;
  /** The largest output of a single attempt (what max_tokens limits). */
  maxAttemptOutputTokens?: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Null when an attempt's model has no price here. */
  costUsd: number | null;
};

// Longest first, so "claude-opus-5-5-…" finds Opus 5.5 before Opus 5.
const PRICED = Object.keys(PRICES).sort((a, b) => b.length - a.length);

/**
 * The price of a model id: its own, or its family's for a dated snapshot id
 * ("claude-opus-5-5-20260401" is priced as claude-opus-5-5).
 */
const priceOf = (model: string) => {
  // Only a date may follow: "claude-opus-5-6" is a different model, not Opus 5.
  const key = PRICED.find(
    (k) => model === k || (model.startsWith(k) && /^-\d{8}$/.test(model.slice(k.length))),
  );
  return key ? PRICES[key] : undefined;
};

/** Whether the model has a price here (the server warns at a call when it hasn't). */
export const isPriced = (model: string) => priceOf(model) !== undefined;

/** The cost of one attempt in US dollars, or null for a model with no known price. */
export function costOf(model: string, t: Tokens): number | null {
  const price = priceOf(model);
  if (!price) return null;
  const usd =
    (t.input_tokens ?? 0) * price.input +
    t.output_tokens * price.output +
    (t.cache_creation_input_tokens ?? 0) * price.cacheWrite +
    (t.cache_read_input_tokens ?? 0) * price.cacheRead;
  return usd / 1_000_000;
}

/**
 * The refusal category of each attempt that declined, in order: one per `fallback`
 * block (its trigger), then the final answer's own if the whole chain declined.
 */
function declines(response: Billed): (string | null)[] {
  const handoffs = (response.content ?? []).flatMap((b) =>
    "type" in b && b.type === "fallback" ? [("trigger" in b && b.trigger?.category) || null] : [],
  );
  return response.stop_reason === "refusal"
    ? [...handoffs, response.stop_details?.category ?? null]
    : handoffs;
}

/**
 * The attempts of a response, each with its own model and whether it is billed. With
 * the refusal fallback, `usage.iterations` lists every attempt (the top-level usage
 * covers only the one that answered); otherwise the response is one attempt. An entry
 * without a model is the model that was asked (`requested`). A decline before any
 * output is billed only in some categories (BILLED_BEFORE_OUTPUT).
 */
export function attemptsOf(response: Billed, requested = response.model) {
  const listed = (response.usage.iterations ?? []).flatMap((i) =>
    "output_tokens" in i
      ? [{ ...i, model: "model" in i && typeof i.model === "string" ? i.model : requested }]
      : [],
  );
  const attempts = listed.length ? listed : [{ ...response.usage, model: response.model }];
  // Each decline has a `fallback` block (or is the final refusal), in order. An attempt
  // with no matching category counts as billed, so the report never understates.
  const categories = declines(response);
  return attempts.map((a, i) => ({
    ...a,
    billed:
      i >= categories.length ||
      a.output_tokens > 0 ||
      BILLED_BEFORE_OUTPUT.has(categories[i] ?? ""),
  }));
}

// Visitor keys are hashed with a salt that lives only as long as the server, so the
// log never holds an address, nor anything that leads back to one later.
// On globalThis, with the rest of this file's state below: every route's bundle has its
// own copy of this module, and they must share one salt, queue, pause and prune clock.
type UsageState = {
  salt: string;
  warned: Set<string>;
  lastPruned: number;
  savesUnderWay: number;
  waitingSaves: (() => void)[];
  savePausedUntil: number;
  inFlight: Set<Promise<void>>;
};
const g = globalThis as { __rootplateAiUsage?: UsageState };
// Fields missing from a copy left by an earlier version (a dev server reload) are filled in.
const S: UsageState = (g.__rootplateAiUsage = {
  salt: randomBytes(16).toString("hex"),
  warned: new Set(),
  lastPruned: 0,
  savesUnderWay: 0,
  waitingSaves: [],
  savePausedUntil: 0,
  inFlight: new Set(),
  ...g.__rootplateAiUsage,
});

/** A short key that groups one visitor's calls while the server runs. */
export const visitorKey = (address: string) =>
  createHash("sha256")
    .update(S.salt + address)
    .digest("hex")
    .slice(0, 16);

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

// Each warning once per server: a database that's down, or a model with no price,
// would otherwise repeat it on every call.
function warnOnce(key: string, ...message: unknown[]) {
  if (S.warned.has(key)) return;
  S.warned.add(key);
  console.error(...message);
}

/** How long a call's record is kept (the privacy policy promises this: src/content/legal). */
export const USAGE_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the records kept start: anything older is deleted, and never reported. */
const keptSince = () => new Date(Date.now() - USAGE_KEEP_DAYS * DAY_MS);

/** Rows deleted per statement, so a long backlog never meets the statement time limit. */
const PRUNE_BATCH = 5000;

/**
 * Deletes the records older than USAGE_KEEP_DAYS, a batch at a time, until done (true) or
 * past `until` (false: more is left for next time). Also the files that
 * held them before the database (development machines only): a day file once all of it
 * is that old, and the single log from before the day files, so nothing outlives the
 * limit there either. Other files are left alone.
 */
export async function pruneUsage(until = Infinity): Promise<boolean> {
  const since = keptSince();
  // Side by side: the old files never depend on the database. A file problem is logged
  // on its own (once) and doesn't count as a failed prune, which retries the rows.
  const [rows] = await Promise.allSettled([
    pruneRows(since, until),
    pruneOldFiles(since.toISOString().slice(0, 10)).catch((err: unknown) =>
      // Each time (at most daily): a file kept past the limit must keep saying so.
      console.error("[ai] Could not delete old usage files in data/ai-usage:", err),
    ),
  ]);
  if (rows.status === "rejected") throw rows.reason;
  return rows.value;
}

/** True once every old row is gone; false if `until` (a time) came first. */
async function pruneRows(since: Date, until: number): Promise<boolean> {
  // Until a batch deletes nothing: another instance pruning at once can make a batch
  // come back short while old rows remain.
  for (;;) {
    const gone = await limited((tx) =>
      tx
        .delete(aiUsage)
        .where(
          inArray(
            aiUsage.id,
            tx
              .select({ id: aiUsage.id })
              .from(aiUsage)
              .where(lt(aiUsage.at, since))
              .limit(PRUNE_BATCH)
              // Rows another instance is deleting are skipped, never waited for.
              .for("update", { skipLocked: true }),
          ),
        )
        .returning({ id: aiUsage.id }),
    );
    if (!gone.length) return true;
    // Past the deadline, a short batch most likely took the last ones (any it skipped
    // are another prune's to delete): only a full one means more is left.
    if (Date.now() > until) return gone.length < PRUNE_BATCH;
  }
}

/** A day file from before the database (data/ai-usage/2026-11-01.jsonl). */
export const OLD_DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

async function pruneOldFiles(firstKeptDay: string) {
  const data = path.join(process.cwd(), "data");
  let listError: unknown = null;
  const days = path.join(data, "ai-usage");
  const names = await fs.readdir(days).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [] as string[]; // no old files: nothing to do
    listError = err; // still try the single old log below, then report it
    return [] as string[];
  });
  const old = names.filter((n) => (n.match(OLD_DAY_FILE)?.[1] ?? firstKeptDay) < firstKeptDay);
  const files = [...old.map((n) => path.join(days, n)), path.join(data, "ai-usage.jsonl")];
  // Every file is tried (one held open by an editor mustn't keep the others).
  const results = await Promise.allSettled(
    files.map(async (f) => {
      await fs.unlink(f);
      console.info(
        f.endsWith("ai-usage.jsonl")
          ? `[ai] Deleted ${f}, the usage log from before one file per day.`
          : `[ai] Deleted ${f}: older than ${USAGE_KEEP_DAYS} days.`,
      );
    }),
  );
  const errors = results.flatMap((r) =>
    r.status === "rejected" && (r.reason as NodeJS.ErrnoException).code !== "ENOENT"
      ? [r.reason]
      : [],
  );
  if (listError) errors.push(listError);
  if (errors.length) throw new AggregateError(errors, "Could not delete old usage files");
}

/** How soon a failed prune is tried again. */
const RETRY_MS = 60 * 60 * 1000;

/**
 * Hands background work to `after`, so a serverless function runs until it's done, or
 * for `waitMs` at most: a database that answers nothing would otherwise keep (and bill)
 * the function until the platform stops it. Only the waiting is cut short; the work
 * itself is never raced, so nothing is reported failed that might still commit.
 */
function inBackground(work: Promise<void>, waitMs: number, started = Promise.resolve()) {
  S.inFlight.add(work);
  void work.finally(() => S.inFlight.delete(work));
  const timers: ReturnType<typeof setTimeout>[] = [];
  const sleep = (ms: number) => new Promise<void>((done) => timers.push(setTimeout(done, ms)));
  let begun = false;
  void started.then(() => (begun = true));
  // `waitMs` from when the work starts (a queued save waits its turn first), and never
  // more than MAX_WAIT_MS in all.
  let over = false;
  const waited = Promise.race([
    // No new timer once the wait is over (it would be left running).
    started.then(() => (over ? undefined : Promise.race([work, sleep(waitMs)]))),
    sleep(MAX_WAIT_MS).then(() => {
      if (!begun)
        warnOnce(
          "turn",
          "[ai] after() stopped waiting for usage records still queued for the database; " +
            "on a serverless host they may be lost (the [ai] log lines have them).",
        );
    }),
  ]).finally(() => {
    over = true;
    timers.forEach(clearTimeout);
  });
  try {
    after(waited);
  } catch {
    // Outside a request (startup's hourly check, a script, a test): it runs all the same.
  }
}

/**
 * Prunes at most once a day: on a call, the report, and an hourly check from server
 * start (src/instrumentation.ts), so a quiet server deletes on time too. Nobody waits for
 * it. A failure is logged and tried again within the hour.
 */
export function pruneSoon() {
  // Not while saving is paused: the database is down or overloaded.
  if (Date.now() - S.lastPruned < DAY_MS || Date.now() < S.savePausedUntil) return;
  S.lastPruned = Date.now();
  inBackground(
    pruneUsage().then(
      () => {},
      (err) => {
        S.lastPruned = Date.now() - DAY_MS + RETRY_MS;
        console.error("[ai] Could not delete old usage records:", err);
      },
    ),
    PRUNE_WAIT_MS,
  );
}

// Longer than a statement may take (5 s, db/limited.ts) plus getting a connection and
// committing, so a save that's still working is waited for.
const SAVE_WAIT_MS = 20_000;
const PRUNE_WAIT_MS = 30_000;
/** The longest `after()` waits for any background work, its turn in the queue included. */
const MAX_WAIT_MS = 60_000;

/**
 * Saves run at most MAX_SAVES_AT_ONCE at a time; the rest wait their turn. A database
 * that stops answering (no error, so no pause) can then hold only that many connections,
 * never the whole pool the rate-limit checks share. Past MAX_WAITING_SAVES waiting, a
 * record is skipped (its [ai] log line is its copy), logged.
 */
const MAX_SAVES_AT_ONCE = 2;
const MAX_WAITING_SAVES = 100;

/** Runs `save` when a place is free (`done`: whether it ran); false if too many wait. */
function queueSave(
  save: () => Promise<void>,
): { started: Promise<void>; done: Promise<boolean> } | false {
  if (S.savesUnderWay >= MAX_SAVES_AT_ONCE && S.waitingSaves.length >= MAX_WAITING_SAVES) {
    return false;
  }
  const turn =
    S.savesUnderWay < MAX_SAVES_AT_ONCE
      ? Promise.resolve()
      : new Promise<void>((go) => S.waitingSaves.push(go));
  if (S.savesUnderWay < MAX_SAVES_AT_ONCE) S.savesUnderWay++;
  // A save whose turn comes while saving is paused is dropped (its [ai] log line stays).
  const done = turn.then(() => (Date.now() < S.savePausedUntil ? false : save().then(() => true)));
  return {
    started: turn,
    done: done.finally(() => {
      const next = S.waitingSaves.shift();
      if (next)
        next(); // the place passes straight to the next save
      else S.savesUnderWay--;
    }),
  };
}

// After a connection error or a timeout, records aren't saved for a while (each is still
// in its [ai] log line): an unreachable or overloaded database would otherwise hold an
// insert per analysis, and the connections every request's rate-limit check needs.
const SAVE_PAUSE_MS = 30_000;
const pauseSaving = () => {
  S.savePausedUntil = Date.now() + SAVE_PAUSE_MS;
  warnOnce(
    "pause",
    `[ai] Usage records aren't saved for ${SAVE_PAUSE_MS / 1000} s after a database error; ` +
      "the [ai] log lines have them, and the cost report will be short by those calls.",
  );
};

/** Records one call. Never throws: a database problem mustn't fail the person's analysis. */
export async function recordUsage(entry: {
  step: AiStep;
  response: Billed;
  /** The model asked, for attempts the API reports without one. */
  requested?: string;
  mealId?: string | null;
  visitor?: string;
}): Promise<UsageRecord> {
  const all = attemptsOf(entry.response, entry.requested);
  const billed = all.filter((a) => a.billed);
  const costs = billed.map((a) => costOf(a.model, a));
  for (const a of billed) {
    if (!isPriced(a.model)) {
      warnOnce(`price ${a.model}`, `[ai] No price for ${a.model}: add it to src/lib/ai-usage.ts.`);
    }
  }
  const record: UsageRecord = {
    at: new Date().toISOString(),
    step: entry.step,
    model: entry.response.model,
    attempts: all.length,
    billedAttempts: billed.length,
    stopReason: entry.response.stop_reason ?? null,
    mealId: entry.mealId ?? null,
    visitor: entry.visitor ?? "unknown",
    inputTokens: sum(billed.map((a) => a.input_tokens ?? 0)),
    outputTokens: sum(billed.map((a) => a.output_tokens)),
    maxAttemptOutputTokens: largest(all.map((a) => a.output_tokens)) ?? 0,
    cacheWriteTokens: sum(billed.map((a) => a.cache_creation_input_tokens ?? 0)),
    cacheReadTokens: sum(billed.map((a) => a.cache_read_input_tokens ?? 0)),
    costUsd: costs.includes(null) ? null : sum(costs as number[]),
  };
  console.info(
    `[ai] ${record.step} ${record.model} attempts=${record.attempts}` +
      ` in=${record.inputTokens} out=${record.outputTokens}` +
      ` cache_write=${record.cacheWriteTokens} cache_read=${record.cacheReadTokens}` +
      ` cost=${record.costUsd === null ? "unknown" : `$${record.costUsd.toFixed(5)}`}` +
      ` meal=${record.mealId ?? "-"} visitor=${record.visitor}`,
  );
  // Saved in the background: the person's answer never waits for the database (a slow or
  // unreachable one would hold every analysis). `after` keeps a serverless function
  // running until the row is written.
  if (Date.now() < S.savePausedUntil) {
    pruneSoon();
    return record; // the [ai] log line above is this record's copy
  }
  const insert = () =>
    limited((tx) =>
      tx.insert(aiUsage).values({
        at: new Date(record.at),
        step: record.step,
        model: record.model,
        attempts: record.attempts,
        billedAttempts: billed.length,
        stopReason: record.stopReason ?? null,
        mealId: record.mealId,
        visitor: record.visitor,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        maxAttemptOutputTokens: record.maxAttemptOutputTokens ?? 0,
        cacheWriteTokens: record.cacheWriteTokens,
        cacheReadTokens: record.cacheReadTokens,
        costUsd: record.costUsd,
      }),
    ).then(() => undefined);
  const queued = queueSave(insert);
  if (!queued) {
    warnOnce(
      "queue",
      `[ai] Over ${MAX_WAITING_SAVES} usage records waiting for the database: skipping ` +
        "some (the [ai] log lines have them; the cost report will be short by those calls).",
    );
    pruneSoon();
    return record;
  }
  const saving = queued.done.then(
    // Saving works again: the next failure or pause is logged again.
    (saved) => {
      if (!saved) return; // dropped while paused
      S.warned.delete("save");
      S.warned.delete("pause");
      S.warned.delete("queue");
      S.warned.delete("turn");
    },
    (err: unknown) => {
      // Unreachable or overloaded: pause, so inserts don't take the connections every
      // request's rate-limit check needs.
      if (isConnectionError(err) || isTimeoutError(err)) pauseSaving();
      warnOnce(
        "save",
        "[ai] Could not save usage records (the [ai] log lines still have them):",
        err,
      );
    },
  );
  inBackground(saving, SAVE_WAIT_MS, queued.started);
  pruneSoon();
  return record;
}

/** Resolves once every save and prune started so far is done (or has failed and been logged). */
export async function usageSaved(): Promise<void> {
  await Promise.all(S.inFlight);
}

/** Every recorded call of the last USAGE_KEEP_DAYS, oldest first (`meal`: one meal's). */
export async function readUsage(meal?: string): Promise<UsageRecord[]> {
  pruneSoon();
  // Records past the limit are left out even before the prune gets to them.
  const kept = gte(aiUsage.at, keptSince());
  const rows = await limited((tx) =>
    tx
      .select()
      .from(aiUsage)
      .where(meal === undefined ? kept : and(kept, eq(aiUsage.mealId, meal)))
      .orderBy(asc(aiUsage.at), asc(aiUsage.id)),
  );
  return rows.map(({ at, ...r }) => {
    const { id, ...record } = r;
    void id; // the row number isn't part of a record
    return { ...record, at: at.toISOString() };
  });
}

// Loops, not Math.max(...list): spreading a long list as arguments overflows the stack.
const largest = (values: number[]) =>
  values.reduce<number | null>((m, v) => (m === null || v > m ? v : m), null);

function stats(costs: (number | null)[]) {
  const known = costs.filter((c): c is number => c !== null);
  return {
    calls: costs.length,
    averageUsd: known.length ? sum(known) / known.length : null,
    maxUsd: largest(known),
  };
}

/**
 * The cost report: per step (with the largest output, to set max_tokens against, and
 * cache writes and reads, to see whether caching pays) and per meal (average and
 * worst case). A meal is its id alone (a random id from the browser): the visitor key
 * changes when the server restarts or another instance answers, which would split a
 * meal in two. Only meals that reached an analysis count (a photo look that stopped
 * there isn't "one analysis"), and meals with an unpriced call are left out, so the
 * figures never look cheaper than they were. No calls means null, not zero.
 */
export function summarizeUsage(records: UsageRecord[]) {
  const steps = (["detect", "analyze"] as const).map((step) => {
    const mine = records.filter((r) => r.step === step);
    return {
      step,
      // Calls that cost something: an unbilled decline would pull the average down.
      ...stats(mine.filter((r) => r.billedAttempts !== 0).map((r) => r.costUsd)),
      models: [...new Set(mine.map((r) => r.model))],
      // Per attempt: max_tokens limits each attempt, not a decline and its fallback together.
      maxOutputTokens: largest(mine.map((r) => r.maxAttemptOutputTokens ?? r.outputTokens)),
      cacheWriteTokens: sum(mine.map((r) => r.cacheWriteTokens)),
      cacheReadTokens: sum(mine.map((r) => r.cacheReadTokens)),
    };
  });

  const meals = new Map<string, { costs: (number | null)[]; analysed: boolean }>();
  for (const r of records) {
    if (!r.mealId) continue;
    const meal = meals.get(r.mealId) ?? { costs: [], analysed: false };
    meal.costs.push(r.costUsd);
    // An analysis that was refused or cut off delivered nothing: not "one analysis" yet.
    meal.analysed ||=
      r.step === "analyze" && r.stopReason !== "refusal" && r.stopReason !== "max_tokens";
    meals.set(r.mealId, meal);
  }
  const totals = [...meals]
    .filter(([, m]) => m.analysed && !m.costs.includes(null))
    .map(([mealId, m]) => ({ mealId, usd: sum(m.costs as number[]) }));
  const worst = totals.reduce<(typeof totals)[number] | null>(
    (w, m) => (!w || m.usd > w.usd ? m : w),
    null,
  );

  return {
    calls: records.length,
    unpricedCalls: records.filter((r) => r.costUsd === null).length,
    steps,
    meals: {
      count: totals.length,
      averageUsd: totals.length ? sum(totals.map((m) => m.usd)) / totals.length : null,
      worst,
    },
  };
}

/** Every call of one meal id, and their total cost (null when unknown or no calls). */
export function mealUsage(records: UsageRecord[], mealId: string) {
  const calls = records.filter((r) => r.mealId === mealId);
  const unknown = !calls.length || calls.some((c) => c.costUsd === null);
  return {
    mealId,
    calls,
    totalUsd: unknown ? null : sum(calls.map((c) => c.costUsd ?? 0)),
  };
}
