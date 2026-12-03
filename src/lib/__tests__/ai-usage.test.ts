import { describe, expect, it } from "vitest";
import { costOf, mealUsage, summarizeUsage, type UsageRecord } from "@/lib/ai-usage";
import { hasFallback, modelFor, takesEffort } from "@/lib/ai-models";

const record = (over: Partial<UsageRecord>): UsageRecord => ({
  at: "2026-12-03T00:00:00.000Z",
  step: "analyze",
  model: "claude-opus-5-5",
  mealId: null,
  visitor: "v",
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  costUsd: 0,
  ...over,
});

describe("costOf", () => {
  it("prices every kind of token", () => {
    const tokens = {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    };
    expect(costOf("claude-opus-5-5", tokens)).toBeCloseTo(4 + 20 + 5 + 0.2);
    expect(costOf("claude-sonnet-5-5", tokens)).toBeCloseTo(2 + 10 + 2.5 + 0.1);
    expect(costOf("claude-haiku-5-5", tokens)).toBeCloseTo(0.1 + 0.5 + 0.125 + 0.01);
  });

  it("is unknown for a model with no price, rather than zero", () => {
    expect(costOf("claude-something-new", { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });
});

describe("summarizeUsage", () => {
  it("gives per-step figures, with the largest output to set max_tokens against", () => {
    const report = summarizeUsage([
      record({ step: "detect", costUsd: 0.01, outputTokens: 200 }),
      record({ step: "detect", costUsd: 0.03, outputTokens: 400 }),
      record({ step: "analyze", costUsd: 0.1, outputTokens: 3000, cacheReadTokens: 900 }),
    ]);
    const [detect, analyze] = report.steps;
    expect(detect).toMatchObject({
      calls: 2,
      averageUsd: 0.02,
      maxUsd: 0.03,
      maxOutputTokens: 400,
    });
    expect(analyze).toMatchObject({ calls: 1, maxOutputTokens: 3000, cacheReadTokens: 900 });
  });

  it("leaves meals with an unpriced call out of the meal figures", () => {
    const report = summarizeUsage([
      record({ mealId: "a", costUsd: 0.02 }),
      record({ mealId: "a", costUsd: 0.04 }),
      record({ mealId: "b", costUsd: null, model: "claude-something-new" }),
      record({ mealId: null, costUsd: 1 }),
    ]);
    expect(report.unpricedCalls).toBe(1);
    expect(report.meals).toEqual({
      count: 1,
      averageUsd: expect.closeTo(0.06, 10),
      worst: { mealId: "a", usd: expect.closeTo(0.06, 10) },
    });
  });

  it("has no figures, not zeros, before any call", () => {
    expect(summarizeUsage([]).meals).toEqual({ count: 0, averageUsd: null, worst: null });
  });
});

describe("mealUsage", () => {
  it("adds up one meal, unknown if any call has no price", () => {
    const all = [record({ mealId: "a", costUsd: 0.01 }), record({ mealId: "a", costUsd: null })];
    expect(mealUsage(all, "a").totalUsd).toBeNull();
    expect(mealUsage(all.slice(0, 1), "a").totalUsd).toBeCloseTo(0.01);
  });
});

describe("models per step", () => {
  it("uses the step's own variable, then ANTHROPIC_MODEL, then Opus 5.5", () => {
    expect(modelFor("detect", {})).toBe("claude-opus-5-5");
    expect(modelFor("detect", { ANTHROPIC_MODEL: "claude-sonnet-5-5" })).toBe("claude-sonnet-5-5");
    expect(
      modelFor("detect", {
        ANTHROPIC_MODEL: "claude-sonnet-5-5",
        ANTHROPIC_MODEL_DETECT: "claude-haiku-5-5",
      }),
    ).toBe("claude-haiku-5-5");
    expect(modelFor("analyze", { ANTHROPIC_MODEL_DETECT: "claude-haiku-5-5" })).toBe(
      "claude-opus-5-5",
    );
  });

  it("knows which models take effort and the refusal fallback", () => {
    expect([takesEffort("claude-opus-5-5"), hasFallback("claude-opus-5-5")]).toEqual([true, true]);
    expect([takesEffort("claude-haiku-5-5"), hasFallback("claude-haiku-5-5")]).toEqual([
      true,
      false,
    ]);
    expect([takesEffort("claude-haiku-4-5"), hasFallback("claude-haiku-4-5")]).toEqual([
      false,
      false,
    ]);
    expect(takesEffort("claude-sonnet-4-5")).toBe(false);
  });
});
