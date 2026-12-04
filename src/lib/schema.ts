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

/** Names are trimmed first, so a name made only of spaces is refused. */
/**
 * Text people send that is stored: no control characters (Postgres refuses NUL, and none
 * belong in a food name or a meal's description).
 */
export const NO_CONTROL_CHARS = /^[^\u0000-\u001f\u007f]*$/;
/** The same for longer text, where tabs and line breaks are fine. */
export const NO_CONTROL_CHARS_BUT_LINES = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/;

export const NameFixSchema = z.object({
  original: z.string().trim().min(1).max(120).regex(NO_CONTROL_CHARS),
  corrected: z.string().trim().min(1).max(120).regex(NO_CONTROL_CHARS),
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
