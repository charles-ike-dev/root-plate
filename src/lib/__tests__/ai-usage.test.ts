import { describe, expect, it } from "vitest";
import { attemptsOf, costOf, mealUsage, summarizeUsage, type UsageRecord } from "@/lib/ai-usage";
import { hasFallback, modelFor, takesEffort } from "@/lib/ai-models";

const record = (over: Partial<UsageRecord>): UsageRecord => ({
  at: "2026-12-03T00:00:00.000Z",
  step: "analyze",
  model: "claude-opus-5-5",
  attempts: 1,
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

  it("prices a dated snapshot id as its family, never as a shorter id's", () => {
    const tokens = { input_tokens: 1_000_000, output_tokens: 0 };
    expect(costOf("claude-opus-5-5-20260401", tokens)).toBeCloseTo(4);
    expect(costOf("claude-opus-5-20260101", tokens)).toBeCloseTo(5);
    // A later version is another model, with its own price: unknown here, not Opus 5's.
    expect(costOf("claude-opus-5-6", tokens)).toBeNull();
  });

  it("is unknown for a model with no price, rather than zero", () => {
    expect(costOf("claude-something-new", { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });
});

describe("attemptsOf", () => {
  const usage = { input_tokens: 10, output_tokens: 5 };

  it("is the whole response when nothing fell back", () => {
    expect(attemptsOf({ model: "claude-opus-5-5", usage })).toEqual([
      { ...usage, model: "claude-opus-5-5", billed: true },
    ]);
  });

  it("lists the declined attempt and the fallback, each with its own model", () => {
    const declined = {
      type: "message",
      model: "claude-opus-5-5",
      input_tokens: 100,
      output_tokens: 40,
    };
    const rescued = {
      type: "fallback_message",
      model: "claude-opus-4-8",
      input_tokens: 100,
      output_tokens: 300,
    };
    const found = attemptsOf({
      model: "claude-opus-4-8",
      usage: { ...usage, iterations: [declined, rescued] },
    });
    expect(found.map((a) => a.model)).toEqual(["claude-opus-5-5", "claude-opus-4-8"]);
    // Both are priced: the fallback models are in the price list.
    expect(found.every((a) => costOf(a.model, a) !== null)).toBe(true);
  });
});

describe("attemptsOf, an attempt reported without a model", () => {
  it("is priced as the model that was asked", () => {
    const found = attemptsOf(
      {
        model: "claude-opus-4-8",
        usage: {
          input_tokens: 1,
          output_tokens: 1,
          iterations: [
            { type: "message", model: null, input_tokens: 100, output_tokens: 40 },
            {
              type: "fallback_message",
              model: "claude-opus-4-8",
              input_tokens: 100,
              output_tokens: 300,
            },
          ],
        },
      },
      "claude-opus-5-5",
    );
    expect(found.map((x) => x.model)).toEqual(["claude-opus-5-5", "claude-opus-4-8"]);
  });
});

describe("a decline before any output", () => {
  const declined = (category: string | null) => ({
    model: "claude-opus-4-8",
    usage: {
      input_tokens: 100,
      output_tokens: 300,
      iterations: [
        { type: "message", model: "claude-opus-5-5", input_tokens: 3000, output_tokens: 0 },
        {
          type: "fallback_message",
          model: "claude-opus-4-8",
          input_tokens: 100,
          output_tokens: 300,
        },
      ],
    },
    content: [
      { type: "fallback", trigger: { type: "refusal", category } },
      { type: "text", text: "{}" },
    ],
    stop_reason: "end_turn",
  });

  it("isn't billed in most categories", () => {
    expect(attemptsOf(declined("cyber")).map((a) => a.billed)).toEqual([false, true]);
    expect(attemptsOf(declined(null)).map((a) => a.billed)).toEqual([false, true]);
  });

  it("is billed in the categories Anthropic bills", () => {
    expect(attemptsOf(declined("bio")).map((a) => a.billed)).toEqual([true, true]);
  });

  it("is billed once it had written something (a decline mid-answer)", () => {
    const mid = declined("cyber");
    mid.usage.iterations[0].output_tokens = 40;
    expect(attemptsOf(mid).map((a) => a.billed)).toEqual([true, true]);
  });

  it("without a fallback: a refusal before any output is unbilled unless its category is", () => {
    const refusal = (category: string) => ({
      model: "claude-opus-5-5",
      usage: { input_tokens: 500, output_tokens: 0 },
      stop_reason: "refusal",
      stop_details: { category },
    });
    expect(attemptsOf(refusal("general_harms"))[0].billed).toBe(false);
    expect(attemptsOf(refusal("frontier_llm"))[0].billed).toBe(true);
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

  it("takes the largest output of one attempt, not a decline and its fallback together", () => {
    const report = summarizeUsage([record({ outputTokens: 18000, maxAttemptOutputTokens: 9000 })]);
    expect(report.steps[1].maxOutputTokens).toBe(9000);
  });

  it("keeps one meal together across visitor keys (a restart or another instance)", () => {
    const report = summarizeUsage([
      record({ mealId: "x", visitor: "a", costUsd: 0.01 }),
      record({ mealId: "x", visitor: "b", costUsd: 0.02 }),
    ]);
    expect(report.meals.count).toBe(1);
    expect(report.meals.worst?.usd).toBeCloseTo(0.03);
  });

  it("doesn't count a refused analysis as a meal, nor an unbilled decline in the averages", () => {
    const report = summarizeUsage([
      record({ mealId: "refused", stopReason: "refusal", billedAttempts: 0, costUsd: 0 }),
      record({ mealId: "ok", stopReason: "end_turn", costUsd: 0.05 }),
    ]);
    expect(report.meals.count).toBe(1);
    expect(report.steps[1].averageUsd).toBeCloseTo(0.05);
  });

  it("counts only meals that reached an analysis", () => {
    const report = summarizeUsage([
      record({ mealId: "looked-only", step: "detect", costUsd: 0.001 }),
      record({ mealId: "analysed", step: "detect", costUsd: 0.001 }),
      record({ mealId: "analysed", step: "analyze", costUsd: 0.05 }),
    ]);
    expect(report.meals.count).toBe(1);
    expect(report.meals.averageUsd).toBeCloseTo(0.051);
  });

  it("copes with a very long history", () => {
    const many = Array.from({ length: 200_000 }, (_, i) => record({ outputTokens: i }));
    expect(summarizeUsage(many).steps[1].maxOutputTokens).toBe(199_999);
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
    // An id with no calls (a typo) is no figure, not a meal that cost nothing.
    expect(mealUsage(all, "nope").totalUsd).toBeNull();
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
    expect(["claude-fable-5", "claude-sonnet-5-5", "claude-opus-5"].every(hasFallback)).toBe(true);
    expect(["claude-sonnet-5", "claude-opus-4-8"].some(hasFallback)).toBe(false);
  });
});
