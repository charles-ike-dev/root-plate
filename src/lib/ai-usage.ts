import { appendFile, mkdir, readFile } from "fs/promises";
import { createHash, randomBytes } from "crypto";
import path from "path";
import type { AiStep } from "./ai-models";

/**
 * Token usage and cost of every AI call (ROO-124 · 31), so the cost of one analysis
 * (a meal: its photo look and its analyses) can be looked up and averaged.
 *
 * Each call is one line in data/ai-usage.jsonl and one "[ai]" line in the server log.
 * Like the corrections file, this is local disk, which serverless hosts don't keep:
 * the log line is the copy that survives there (phase 2 moves this to the database).
 */

/** US dollars per million tokens, first-party Claude API rates (5-minute cache writes). */
type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };

// From Anthropic's price list; check it again when adding a model or before quoting
// figures. Haiku 5.5's rate is for prompts up to 100K tokens (ours are far smaller).
// Opus 5, Opus 4.8 and Sonnet 5 are here because the refusal fallback can answer with
// them.
const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  "claude-opus-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2 },
};

/** The token counts of one attempt, as the API reports them. */
export type Tokens = {
  input_tokens: number | null;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/** What recordUsage needs from a response: the model and its usage. */
export type Billed = {
  model: string;
  usage: Tokens & { iterations?: ((Tokens & { model?: string }) | object)[] | null };
};

export type UsageRecord = {
  at: string;
  step: AiStep;
  /** The model that answered (a refusal fallback can differ from the one asked). */
  model: string;
  /** Billed attempts: more than 1 when a model declined and a fallback answered. */
  attempts: number;
  /** The meal (one run through the flow) the call belongs to, when the browser sent it. */
  mealId: string | null;
  /** A pseudonymous visitor key (see visitorKey), until people sign in. */
  visitor: string;
  inputTokens: number;
  outputTokens: number;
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
  const key = PRICED.find((k) => model === k || model.startsWith(`${k}-`));
  return key ? PRICES[key] : undefined;
};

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
 * The billed attempts of a response, each with its own model. With the refusal
 * fallback, `usage.iterations` lists the declined attempt and the fallback's (the
 * top-level usage covers only the attempt that answered); otherwise it's one attempt.
 * An entry without a model is the model that was asked (`requested`).
 */
export function attemptsOf(response: Billed, requested = response.model) {
  const listed = (response.usage.iterations ?? []).flatMap((i) =>
    "output_tokens" in i
      ? [{ ...i, model: "model" in i && typeof i.model === "string" ? i.model : requested }]
      : [],
  );
  return listed.length ? listed : [{ ...response.usage, model: response.model }];
}

// Visitor keys are hashed with a salt that lives only as long as the server, so the
// log never holds an address, nor anything that leads back to one later.
const SALT = randomBytes(16).toString("hex");

/** A short key that groups one visitor's calls while the server runs. */
export const visitorKey = (address: string) =>
  createHash("sha256")
    .update(SALT + address)
    .digest("hex")
    .slice(0, 16);

const usageFile = () => path.join(process.cwd(), "data", "ai-usage.jsonl");

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Records one call. Never throws: a full disk mustn't fail the person's analysis. */
export async function recordUsage(entry: {
  step: AiStep;
  response: Billed;
  /** The model asked, for attempts the API reports without one. */
  requested?: string;
  mealId?: string | null;
  visitor?: string;
}): Promise<UsageRecord> {
  const attempts = attemptsOf(entry.response, entry.requested);
  const costs = attempts.map((a) => costOf(a.model, a));
  const record: UsageRecord = {
    at: new Date().toISOString(),
    step: entry.step,
    model: entry.response.model,
    attempts: attempts.length,
    mealId: entry.mealId ?? null,
    visitor: entry.visitor ?? "unknown",
    inputTokens: sum(attempts.map((a) => a.input_tokens ?? 0)),
    outputTokens: sum(attempts.map((a) => a.output_tokens)),
    cacheWriteTokens: sum(attempts.map((a) => a.cache_creation_input_tokens ?? 0)),
    cacheReadTokens: sum(attempts.map((a) => a.cache_read_input_tokens ?? 0)),
    costUsd: costs.includes(null) ? null : sum(costs as number[]),
  };
  console.info(
    `[ai] ${record.step} ${record.model} attempts=${record.attempts}` +
      ` in=${record.inputTokens} out=${record.outputTokens}` +
      ` cache_write=${record.cacheWriteTokens} cache_read=${record.cacheReadTokens}` +
      ` cost=${record.costUsd === null ? "unknown" : `$${record.costUsd.toFixed(5)}`}` +
      ` meal=${record.mealId ?? "-"} visitor=${record.visitor}`,
  );
  try {
    await mkdir(path.dirname(usageFile()), { recursive: true });
    await appendFile(usageFile(), JSON.stringify(record) + "\n");
  } catch (err) {
    console.error("[ai] Could not save the usage record:", err);
  }
  return record;
}

/** Every recorded call, oldest first. Lines that can't be read are skipped. */
export async function readUsage(): Promise<UsageRecord[]> {
  let text: string;
  try {
    text = await readFile(usageFile(), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return text.split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try {
      return [JSON.parse(line) as UsageRecord];
    } catch {
      return [];
    }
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
 * meal in two. Meals with an unpriced call are left out of the meal figures, so they
 * never look cheaper than they were.
 */
export function summarizeUsage(records: UsageRecord[]) {
  const steps = (["detect", "analyze"] as const).map((step) => {
    const mine = records.filter((r) => r.step === step);
    return {
      step,
      ...stats(mine.map((r) => r.costUsd)),
      models: [...new Set(mine.map((r) => r.model))],
      maxOutputTokens: largest(mine.map((r) => r.outputTokens)) ?? 0,
      cacheWriteTokens: sum(mine.map((r) => r.cacheWriteTokens)),
      cacheReadTokens: sum(mine.map((r) => r.cacheReadTokens)),
    };
  });

  const meals = new Map<string, (number | null)[]>();
  for (const r of records) {
    if (!r.mealId) continue;
    const costs = meals.get(r.mealId);
    if (costs) costs.push(r.costUsd);
    else meals.set(r.mealId, [r.costUsd]);
  }
  const totals = [...meals]
    .filter(([, costs]) => !costs.includes(null))
    .map(([mealId, costs]) => ({ mealId, usd: sum(costs as number[]) }));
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

/** Every call of one meal id, and their total cost. */
export function mealUsage(records: UsageRecord[], mealId: string) {
  const calls = records.filter((r) => r.mealId === mealId);
  const unknown = calls.some((c) => c.costUsd === null);
  return {
    mealId,
    calls,
    totalUsd: unknown ? null : sum(calls.map((c) => c.costUsd ?? 0)),
  };
}
