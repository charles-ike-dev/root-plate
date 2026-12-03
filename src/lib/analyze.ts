import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import {
  AnalysisSchema,
  DetectionSchema,
  type Analysis,
  type Detection,
  type NameFix,
} from "./schema";
import { relevantCorrections } from "./corrections";
import type { ImageType } from "./photo-rules";
import { hasFallback, modelFor, takesEffort, type AiStep } from "./ai-models";
import { recordUsage } from "./ai-usage";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

/** Who a call is for, so its cost can be looked up per meal and per visitor. */
export type CallContext = { mealId?: string | null; visitor?: string };

/**
 * The model for a step (ANTHROPIC_MODEL_DETECT / _ANALYZE, else ANTHROPIC_MODEL), with
 * only the options that model accepts: effort, and the server-side refusal fallback
 * (if a safety classifier declines, the API retries on a fallback model).
 */
function stepOptions(step: AiStep, level: "low" | "medium") {
  const model = modelFor(step);
  return {
    model,
    ...(hasFallback(model)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
    effort: takesEffort(model) ? { effort: level } : {},
  };
}

/**
 * System prompt blocks, the last one marked for prompt caching: the same prefix on
 * every call is then read from the cache at a fraction of the input price. (A prefix
 * under the model's minimum, 512 tokens on current models, is simply not cached; the
 * cache reads in the usage records show whether it is.)
 */
function cachedSystem(...texts: string[]): Anthropic.Beta.BetaTextBlockParam[] {
  return texts.map((text, i) => ({
    type: "text" as const,
    text,
    ...(i === texts.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
}

export { ALLOWED_IMAGE_TYPES, type ImageType } from "./photo-rules";

const SYSTEM = `You are a nutrition analyst inside a food analysis app.
The user sends a photo of a meal, a text description, or both. Identify every distinct food, break each one into its raw ingredients, and estimate weights and calories.

Guidelines:
- Estimate realistic portions from visual cues (plate size, utensils, hands) or the description. Include hidden ingredients that are usually present, such as cooking oil, butter, sugar and sauces, and count their calories.
- Calories per ingredient are point estimates; per-food and total calories are ranges that reflect real uncertainty (photo estimates are typically within 20 to 40 percent).
- For each food, estimate nutrients for the whole portion: protein, carbohydrate, fat, saturated fat, fiber and sugar in grams, and sodium in milligrams. Keep them consistent with the ingredients and calories.
- Use confidence "low" when you cannot tell what a food is; give your best guess as the name so the user can correct it.
- Health score is for an average healthy adult: weigh protein, fiber, vegetables, added sugar, saturated fat, sodium, processing and portion size. Keep pros and cons short and concrete.
- Compatibility and pairings must be grounded in nutrition science (for example vitamin C improving iron absorption, calcium or tea reducing iron absorption, known food and drug interactions such as grapefruit). If a pairing rule comes from tradition rather than evidence, say so in the reason. Give 3 to 5 compatible and 2 to 4 incompatible items.
- If the input contains no food, set notFood to true and return empty lists, zero calories and a score of 1.
- Never give medical advice or claim an allergen is absent.

Earlier users of the app have corrected food names. Treat these corrections as reliable knowledge about how dishes look and are named, and apply them when the same dish appears.`;

export class AnalysisError extends Error {}

async function pastCorrectionsBlock(query: string): Promise<string | null> {
  const past = await relevantCorrections(query);
  if (!past.length) return null;
  return (
    "<past_corrections>\n" +
    past
      .map(
        (c) =>
          `- Shown as "${c.original}" but it was "${c.corrected}"` +
          (c.context ? ` (description: ${c.context.slice(0, 200)})` : ""),
      )
      .join("\n") +
    "\n</past_corrections>"
  );
}

function checkStop(stop: string | null) {
  if (stop === "refusal") {
    throw new AnalysisError("The AI declined to analyze this input.");
  }
  if (stop === "max_tokens") {
    throw new AnalysisError("The analysis was too long. Try a simpler meal.");
  }
}

const DETECT_SYSTEM = `You look at a photo of a meal and say briefly what it is, so the user can confirm it before a full nutrition analysis.
Name each distinct dish or food using its common name (use the regional name when you recognize one, e.g. "harira", "msemen"). Write a one or two sentence description covering the dishes, visible ingredients, likely cooking method and the portion size.
Earlier users of the app have corrected food names. Treat these corrections as reliable knowledge and apply them when the same dish appears.
If there is no food or drink in the image, set isFood to false.`;

export async function detectFood(
  image: { data: string; mediaType: ImageType },
  context: CallContext = {},
): Promise<Detection> {
  // The photo look ranks corrections without a query, so the block is the same for
  // every visitor: it goes in the cached system prompt rather than the message.
  const past = await pastCorrectionsBlock("");
  const { model, effort, ...options } = stepOptions("detect", "low");
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 4000,
    system: cachedSystem(...[DETECT_SYSTEM, past].filter((t): t is string => !!t)),
    ...options,
    output_config: {
      ...effort,
      format: betaZodOutputFormat(DetectionSchema),
    },
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: image.mediaType, data: image.data },
          },
          { type: "text", text: "What food is in this photo?" },
        ],
      },
    ],
  });
  // Recorded before the stop check: a refused or cut-off answer is billed too.
  await recordUsage({ step: "detect", model: response.model, usage: response.usage, ...context });
  checkStop(response.stop_reason);
  if (!response.parsed_output) {
    throw new AnalysisError("The AI returned an unexpected format. Please try again.");
  }
  return response.parsed_output;
}

export async function analyzeFood(
  input: {
    text?: string;
    image?: { data: string; mediaType: ImageType };
    nameFixes?: NameFix[];
  },
  context: CallContext = {},
): Promise<Analysis> {
  const text = input.text?.trim() ?? "";
  const parts: string[] = [];
  const past = await pastCorrectionsBlock(
    `${text} ${input.nameFixes?.map((f) => f.corrected).join(" ") ?? ""}`,
  );
  if (past) parts.push(past);
  if (input.nameFixes?.length) {
    parts.push(
      "<user_confirmed_names>\nThe user says these foods in this meal are named as follows. Use these names and re-estimate the ingredients and calories for them:\n" +
        input.nameFixes.map((f) => `- "${f.original}" is actually "${f.corrected}"`).join("\n") +
        "\n</user_confirmed_names>",
    );
  }
  parts.push(
    text
      ? `<meal_description>\nThe user confirmed this description of the meal${input.image ? "; where it differs from the photo, trust the description" : ""}:\n${text}\n</meal_description>`
      : "Analyze the meal in the photo.",
  );

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.image) {
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: input.image.mediaType,
        data: input.image.data,
      },
    });
  }
  content.push({ type: "text", text: parts.join("\n\n") });

  const { model, effort, ...options } = stepOptions("analyze", "medium");
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    system: cachedSystem(SYSTEM),
    ...options,
    output_config: {
      ...effort,
      format: betaZodOutputFormat(AnalysisSchema),
    },
    messages: [{ role: "user", content }],
  });

  await recordUsage({ step: "analyze", model: response.model, usage: response.usage, ...context });
  checkStop(response.stop_reason);
  if (!response.parsed_output) {
    throw new AnalysisError("The AI returned an unexpected format. Please try again.");
  }
  return response.parsed_output;
}
