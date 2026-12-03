/**
 * Which Claude model each AI step uses, and what each model accepts (ROO-124 · 31).
 *
 * ANTHROPIC_MODEL sets both steps (default claude-opus-5-5). ANTHROPIC_MODEL_DETECT
 * (the quick photo look) and ANTHROPIC_MODEL_ANALYZE (the full analysis) override it
 * for one step, so a cheaper model can be tried for one step with no code change.
 * Check result quality before switching (see the README).
 */
export type AiStep = "detect" | "analyze";

export const DEFAULT_MODEL = "claude-opus-5-5";

type ModelEnv = Record<string, string | undefined>;

export function modelFor(step: AiStep, env: ModelEnv = process.env): string {
  const own = step === "detect" ? env.ANTHROPIC_MODEL_DETECT : env.ANTHROPIC_MODEL_ANALYZE;
  return own?.trim() || env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

// Haiku 4.5, Sonnet 4.5 and older models reject `effort`.
const NO_EFFORT = /haiku-4|claude-3|sonnet-4-5|opus-4-[01]/;

/** Whether the model takes `output_config.effort`. */
export const takesEffort = (model: string) => !NO_EFFORT.test(model);

/**
 * Whether the model has the server-side refusal fallback. Older models don't, and no
 * Haiku does (Haiku 5.5 included, though it takes `effort`).
 */
export const hasFallback = (model: string) => takesEffort(model) && !/haiku/.test(model);
