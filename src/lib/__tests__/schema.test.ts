import { describe, expect, it } from "vitest";
import { AnalysisSchema, DetectionSchema, FOOD_NAME_MAX, NameFixSchema } from "@/lib/schema";

const validAnalysis = () => ({
  notFood: false,
  foods: [
    {
      name: "Chicken tagine",
      confidence: "high",
      portion: { description: "1 medium bowl", grams: 350 },
      ingredients: [
        { name: "Chicken thigh", grams: 150, kcal: 280 },
        { name: "Olive oil", grams: 10, kcal: 88 },
      ],
      kcal: { low: 450, high: 600 },
      nutrients: {
        protein: 35,
        carbs: 20,
        fat: 25,
        saturatedFat: 6,
        fiber: 5,
        sugar: 8,
        sodium: 900,
      },
    },
  ],
  totalKcal: { low: 450, high: 600 },
  health: { score: 7, verdict: "A balanced meal.", pros: ["High protein"], cons: ["Salty"] },
  compatibility: { verdict: "good", notes: ["Vegetables add fibre."] },
  pairings: {
    compatible: [{ item: "Lemon", reason: "Vitamin C helps iron absorption." }],
    incompatible: [{ item: "Black tea", reason: "Tannins reduce iron absorption." }],
  },
});

describe("AnalysisSchema", () => {
  it("accepts a valid analysis", () => {
    expect(AnalysisSchema.safeParse(validAnalysis()).success).toBe(true);
  });

  it("accepts the 'not food' shape: empty lists and zero calories", () => {
    const notFood = {
      ...validAnalysis(),
      notFood: true,
      foods: [],
      totalKcal: { low: 0, high: 0 },
      health: { score: 1, verdict: "No food found.", pros: [], cons: [] },
      compatibility: { verdict: "mixed", notes: [] },
      pairings: { compatible: [], incompatible: [] },
    };
    expect(AnalysisSchema.safeParse(notFood).success).toBe(true);
  });

  it.each([
    [
      "a missing top-level field",
      (a: ReturnType<typeof validAnalysis>) => delete (a as Partial<typeof a>).totalKcal,
    ],
    [
      "a missing nutrient",
      (a: ReturnType<typeof validAnalysis>) =>
        delete (a.foods[0].nutrients as Partial<(typeof a.foods)[0]["nutrients"]>).sodium,
    ],
    [
      "a string where a number belongs",
      (a: ReturnType<typeof validAnalysis>) =>
        ((a.foods[0].kcal as unknown as { low: string }).low = "450"),
    ],
    [
      "an unknown confidence value",
      (a: ReturnType<typeof validAnalysis>) =>
        ((a.foods[0] as { confidence: string }).confidence = "certain"),
    ],
    [
      "an unknown compatibility verdict",
      (a: ReturnType<typeof validAnalysis>) =>
        ((a.compatibility as { verdict: string }).verdict = "great"),
    ],
    [
      "a pairing without a reason",
      (a: ReturnType<typeof validAnalysis>) =>
        delete (a.pairings.compatible[0] as Partial<{ reason: string }>).reason,
    ],
  ])("rejects %s", (_, breakIt) => {
    const a = validAnalysis();
    breakIt(a);
    expect(AnalysisSchema.safeParse(a).success).toBe(false);
  });
});

describe("DetectionSchema", () => {
  it("accepts a valid detection and rejects one without a description", () => {
    const d = {
      isFood: true,
      foods: [{ name: "Harira", confidence: "medium" }],
      description: "A bowl of soup.",
    };
    expect(DetectionSchema.safeParse(d).success).toBe(true);
    expect(DetectionSchema.safeParse({ isFood: d.isFood, foods: d.foods }).success).toBe(false);
  });
});

describe("NameFixSchema", () => {
  it("needs a name on both sides, cutting a long one to its limit (ROO-135)", () => {
    expect(NameFixSchema.safeParse({ original: "Soup", corrected: "Harira" }).success).toBe(true);
    expect(NameFixSchema.safeParse({ original: "", corrected: "Harira" }).success).toBe(false);
    expect(NameFixSchema.safeParse({ original: "Soup", corrected: "   " }).success).toBe(false);
    expect(NameFixSchema.parse({ original: " Soup ", corrected: "Harira " })).toEqual({
      original: "Soup",
      corrected: "Harira",
    });
    // Cut, not refused: the person's whole request shouldn't fail over one long name.
    const long = NameFixSchema.parse({ original: "y".repeat(200), corrected: "x".repeat(121) });
    expect(long.corrected).toHaveLength(FOOD_NAME_MAX);
    expect(long.original).toHaveLength(120);
    expect(NameFixSchema.safeParse({ original: "Soup", corrected: "x".repeat(5001) }).success).toBe(
      false,
    );
  });
});
