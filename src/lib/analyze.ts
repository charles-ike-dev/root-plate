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

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

export const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";

// Haiku 4.5, Sonnet 4.5 and older models reject `effort` and have no
// server-side refusal fallback, so only send those to newer models.
const LEGACY_MODEL = /haiku|sonnet-4-5|opus-4-[01]|claude-3/.test(MODEL);

const FALLBACK_OPTIONS = LEGACY_MODEL
  ? {}
  : // If a safety classifier declines, the API retries on a fallback model.
    { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

function effort(level: "low" | "medium") {
  return LEGACY_MODEL ? {} : { effort: level };
}

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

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

export async function detectFood(image: {
  data: string;
  mediaType: ImageType;
}): Promise<Detection> {
  const past = await pastCorrectionsBlock("");
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    system: DETECT_SYSTEM,
    ...FALLBACK_OPTIONS,
    output_config: {
      ...effort("low"),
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
          {
            type: "text",
            text: [past, "What food is in this photo?"].filter(Boolean).join("\n\n"),
          },
        ],
      },
    ],
  });
  checkStop(response.stop_reason);
  if (!response.parsed_output) {
    throw new AnalysisError("The AI returned an unexpected format. Please try again.");
  }
  return response.parsed_output;
}

export async function analyzeFood(input: {
  text?: string;
  image?: { data: string; mediaType: ImageType };
  nameFixes?: NameFix[];
}): Promise<Analysis> {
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

  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    ...FALLBACK_OPTIONS,
    output_config: {
      ...effort("medium"),
      format: betaZodOutputFormat(AnalysisSchema),
    },
    messages: [{ role: "user", content }],
  });

  checkStop(response.stop_reason);
  if (!response.parsed_output) {
    throw new AnalysisError("The AI returned an unexpected format. Please try again.");
  }
  return response.parsed_output;
}
