import { describe, expect, it } from "vitest";
import { kcalText, scaledNutrients, scaledTotal, stepPortion } from "@/lib/portions";
import type { Analysis } from "@/lib/schema";

const nutrients = {
  protein: 10,
  carbs: 20,
  fat: 5,
  saturatedFat: 1,
  fiber: 4,
  sugar: 3,
  sodium: 400,
};
const meal = {
  foods: [
    { kcal: { low: 100, high: 200 }, nutrients },
    { kcal: { low: 50, high: 50 }, nutrients },
  ],
  totalKcal: { low: 160, high: 250 },
} as unknown as Analysis;

describe("portions", () => {
  it("shows a range, or one number when both ends round the same", () => {
    expect(kcalText({ low: 300.4, high: 400 })).toBe("300–400");
    expect(kcalText({ low: 349.6, high: 350.4 })).toBe("350");
  });

  it("steps through the portion sizes and stops at the ends", () => {
    expect(stepPortion(1, 1)).toBe(1.25);
    expect(stepPortion(1, -1)).toBe(0.75);
    expect(stepPortion(3, 1)).toBe(3);
    expect(stepPortion(0.25, -1)).toBe(0.25);
  });

  it("scales the total from the AI's own total, so its rounding is kept", () => {
    expect(scaledTotal(meal, () => 1)).toEqual({ low: 160, high: 250 });
    expect(scaledTotal(meal, (i) => (i === 0 ? 2 : 1))).toEqual({ low: 260, high: 450 });
  });

  it("never goes below zero", () => {
    const odd = { ...meal, totalKcal: { low: 10, high: 10 } } as Analysis;
    expect(scaledTotal(odd, () => 0.25).low).toBe(0);
  });

  it("sums scaled nutrients, or gives none when a food has none", () => {
    expect(scaledNutrients(meal, (i) => (i === 0 ? 2 : 1))?.protein).toBe(30);
    const missing = { ...meal, foods: [meal.foods[0], { kcal: meal.foods[1].kcal }] } as Analysis;
    expect(scaledNutrients(missing, () => 1)).toBeNull();
  });
});
