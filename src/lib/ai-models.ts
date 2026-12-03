/**
 * Which Claude model each AI step uses, and what each model accepts (ROO-124 · 31).
 *
 * ANTHROPIC_MODEL sets both steps (default claude-opus-5-5). ANTHROPIC_MODEL_DETECT
 * (the quick photo look) and ANTHROPIC_MODEL_ANALYZE (the full analysis) override it
 * for one step, so a cheaper model can be tried for one step with no code change.
 * Check result quality before switching (README: "AI cost").
 */
export type AiStep = "detect" | "analyze";

export const DEFAULT_MODEL = "claude-opus-5-5";

type ModelEnv = Record<string, string | undefined>;

export function modelFor(step: AiStep, env: ModelEnv = process.env): string {
  const own = step === "detect" ? env.ANTHROPIC_MODEL_DETECT : env.ANTHROPIC_MODEL_ANALYZE;
  return own?.trim() || env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

// Allow-lists by model family: a listed family (its versions and dated ids) gets the
// option, and any other model gets neither, rather than one it rejects with a 400.
const EFFORT = /^claude-(opus-4-[5-9]|opus-5|sonnet-4-6|sonnet-5|haiku-5|fable-5|mythos-5)/;
// The fallback: the models Anthropic documents it for (Fable and Mythos 5.x, Opus 5.x,
// Sonnet 5.5); Haiku 5.5 declines without one.
const FALLBACK = /^claude-(opus-5|sonnet-5-5|fable-5|mythos-5)/;

/** Whether the model takes `output_config.effort` (the levels used here: low, medium). */
export const takesEffort = (model: string) => EFFORT.test(model);

/**
 * Whether the model has the server-side refusal fallback. No Haiku has it (Haiku 5.5
 * takes effort, though).
 */
export const hasFallback = (model: string) => FALLBACK.test(model);
