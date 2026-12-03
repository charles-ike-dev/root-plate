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
const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};

/** The token counts of one call, as the API reports them in `usage`. */
export type Tokens = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export type UsageRecord = {
  at: string;
  step: AiStep;
  /** The model that answered (a refusal fallback can differ from the one asked). */
  model: string;
  /** The meal (one run through the flow) the call belongs to, when the browser sent it. */
  mealId: string | null;
  /** A pseudonymous visitor key (see visitorKey), until people sign in. */
  visitor: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Null for a model with no price here. */
  costUsd: number | null;
};

/** The cost of one call in US dollars, or null for a model with no known price. */
export function costOf(model: string, t: Tokens): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const usd =
    t.input_tokens * price.input +
    t.output_tokens * price.output +
    (t.cache_creation_input_tokens ?? 0) * price.cacheWrite +
    (t.cache_read_input_tokens ?? 0) * price.cacheRead;
  return usd / 1_000_000;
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

/** Records one call. Never throws: a full disk mustn't fail the person's analysis. */
export async function recordUsage(entry: {
  step: AiStep;
  model: string;
  usage: Tokens;
  mealId?: string | null;
  visitor?: string;
}): Promise<UsageRecord> {
  const record: UsageRecord = {
    at: new Date().toISOString(),
    step: entry.step,
    model: entry.model,
    mealId: entry.mealId ?? null,
    visitor: entry.visitor ?? "unknown",
    inputTokens: entry.usage.input_tokens,
    outputTokens: entry.usage.output_tokens,
    cacheWriteTokens: entry.usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: entry.usage.cache_read_input_tokens ?? 0,
    costUsd: costOf(entry.model, entry.usage),
  };
  console.info(
    `[ai] ${record.step} ${record.model} in=${record.inputTokens} out=${record.outputTokens}` +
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

type Stats = { calls: number; averageUsd: number | null; maxUsd: number | null };

function stats(costs: (number | null)[]): Stats {
  const known = costs.filter((c): c is number => c !== null);
  return {
    calls: costs.length,
    averageUsd: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
    maxUsd: known.length ? Math.max(...known) : null,
  };
}

/**
 * The cost report: per step (with the largest output, to set max_tokens against) and
 * per meal (average and worst case). Meals with any unpriced call are left out of the
 * meal figures, so they never look cheaper than they were.
 */
export function summarizeUsage(records: UsageRecord[]) {
  const steps = (["detect", "analyze"] as const).map((step) => {
    const mine = records.filter((r) => r.step === step);
    return {
      step,
      ...stats(mine.map((r) => r.costUsd)),
      models: [...new Set(mine.map((r) => r.model))],
      maxOutputTokens: mine.length ? Math.max(...mine.map((r) => r.outputTokens)) : 0,
      cacheReadTokens: mine.reduce((a, r) => a + r.cacheReadTokens, 0),
    };
  });

  const meals = new Map<string, UsageRecord[]>();
  for (const r of records) {
    if (r.mealId) meals.set(r.mealId, [...(meals.get(r.mealId) ?? []), r]);
  }
  const priced = [...meals].filter(([, calls]) => calls.every((c) => c.costUsd !== null));
  const totals = priced.map(([id, calls]) => ({
    id,
    usd: calls.reduce((a, c) => a + (c.costUsd ?? 0), 0),
  }));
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
      averageUsd: totals.length ? totals.reduce((a, m) => a + m.usd, 0) / totals.length : null,
      worst: worst ? { mealId: worst.id, usd: worst.usd } : null,
    },
  };
}

/** Every call of one meal, and their total cost. */
export function mealUsage(records: UsageRecord[], mealId: string) {
  const calls = records.filter((r) => r.mealId === mealId);
  const unknown = calls.some((c) => c.costUsd === null);
  return {
    mealId,
    calls,
    totalUsd: unknown ? null : calls.reduce((a, c) => a + (c.costUsd ?? 0), 0),
  };
}
