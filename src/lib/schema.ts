import { z } from "zod";

const KcalRange = z.object({
  low: z.number().describe("Lower estimate in kcal"),
  high: z.number().describe("Upper estimate in kcal"),
});

export const IngredientSchema = z.object({
  name: z.string(),
  grams: z.number().describe("Estimated weight in grams"),
  kcal: z.number().describe("Estimated calories for this amount"),
});

export const NutrientsSchema = z.object({
  protein: z.number().describe("Grams of protein in the whole portion"),
  carbs: z.number().describe("Grams of carbohydrate in the whole portion"),
  fat: z.number().describe("Grams of fat in the whole portion"),
  saturatedFat: z.number().describe("Grams of saturated fat in the whole portion"),
  fiber: z.number().describe("Grams of fibre in the whole portion"),
  sugar: z.number().describe("Grams of sugar in the whole portion"),
  sodium: z.number().describe("Milligrams of sodium in the whole portion"),
});

export const FoodSchema = z.object({
  name: z.string().describe("Common name of the dish or food item"),
  confidence: z.enum(["high", "medium", "low"]),
  portion: z.object({
    description: z.string().describe("e.g. '1 medium bowl', '2 slices'"),
    grams: z.number(),
  }),
  ingredients: z.array(IngredientSchema),
  kcal: KcalRange,
  nutrients: NutrientsSchema,
});

export const AnalysisSchema = z.object({
  notFood: z.boolean().describe("True if the input does not show or describe any food"),
  foods: z.array(FoodSchema),
  totalKcal: KcalRange,
  health: z.object({
    score: z.number().describe("Integer from 1 (very unhealthy) to 10 (very healthy)"),
    verdict: z.string().describe("One sentence summary"),
    pros: z.array(z.string()),
    cons: z.array(z.string()),
  }),
  compatibility: z.object({
    verdict: z.enum(["good", "mixed", "poor"]),
    notes: z.array(z.string()),
  }),
  pairings: z.object({
    compatible: z.array(z.object({ item: z.string(), reason: z.string() })),
    incompatible: z.array(z.object({ item: z.string(), reason: z.string() })),
  }),
});

export type Analysis = z.infer<typeof AnalysisSchema>;
export type Food = z.infer<typeof FoodSchema>;
export type Nutrients = z.infer<typeof NutrientsSchema>;

/**
 * Control and hidden characters in text that is stored (Postgres refuses NUL, and none
 * belong in a food name): C0 and C1 controls, DEL, the Unicode line and paragraph
 * separators, and invisible ones that change how text reads (zero-width space, direction
 * marks and overrides, word joiner, byte-order mark). The zero-width joiner and
 * non-joiner stay: some scripts, Persian among them, need them inside words. Invisible
 * ones are removed; controls become a space. Names lose them all; longer text keeps tabs
 * and line breaks.
 */
/** Invisible characters that change how text reads: removed outright, never split a word. */
const INVISIBLE = /[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]+/g;

export const stripControl = (s: string) =>
  s
    .replace(INVISIBLE, "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim();
export const stripControlButLines = (s: string) =>
  s
    .replace(INVISIBLE, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim();

/** The longest food name a person can give (ROO-135). */
export const FOOD_NAME_MAX = 80;

/**
 * Characters a food name may hold (ROO-135): letters and marks of any script, digits,
 * spaces, the zero-width joiner and non-joiner some scripts need, and the punctuation
 * dish names use (' ’ & , . ( ) / + - % °). Anything else (angle brackets, quotes, braces)
 * is removed, so a name can't close a prompt block or a quotation around it.
 */
const NOT_NAME = /[^\p{L}\p{M}\p{N}\u200c\u200d '’&,.()/+%°-]+/gu;

/**
 * A food name as stored and sent to the AI: any kind of space made a plain one and any
 * dash a plain one, other punctuation and symbols turned into spaces (so words never
 * join), characters that show nothing removed (but the joiners some scripts need between
 * letters), and kept to `max` characters. A name with no letter or digit left is "".
 */
export const cleanFoodName = (s: string, max = FOOD_NAME_MAX) => {
  const name = cutTo(
    max,
    stripControl(s.replace(/\s+/g, " "))
      .replace(/(?![\u200c\u200d])\p{Default_Ignorable_Code_Point}/gu, "")
      .replace(/\p{Pd}/gu, "-")
      .replace(NOT_NAME, " ")
      .replace(/(?<![\p{L}\p{M}])[\u200c\u200d]+|[\u200c\u200d]+(?![\p{L}\p{M}])/gu, "")
      .replace(/ +/g, " ")
      .trim(),
  ).trim();
  return /[\p{L}\p{N}]/u.test(name) ? name : "";
};

/** The first `max` characters, counted by code point (never half a surrogate pair). */
const cutTo = (max: number, s: string) => Array.from(s).slice(0, max).join("");

/**
 * Names are cleaned first, so a name made only of spaces or symbols is refused; a long
 * one is cut to its limit rather than refusing the person's whole request.
 */
export const NameFixSchema = z.object({
  original: z
    .string()
    .max(5000)
    .transform((s) => cleanFoodName(s, 120))
    .pipe(z.string().min(1)),
  corrected: z
    .string()
    .max(5000)
    .transform((s) => cleanFoodName(s))
    .pipe(z.string().min(1)),
});
export type NameFix = z.infer<typeof NameFixSchema>;

/** What happened to each fix sent to POST /api/corrections: saved, the same name twice, queue full, or an error. */
export type FixResult = "saved" | "same" | "refused" | "failed";

export const DetectionSchema = z.object({
  isFood: z.boolean().describe("False if the image shows no food or drink"),
  foods: z.array(
    z.object({
      name: z.string(),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
  description: z
    .string()
    .describe(
      "One or two plain sentences describing the meal: dishes, visible ingredients, cooking method and portion size",
    ),
});
export type Detection = z.infer<typeof DetectionSchema>;
