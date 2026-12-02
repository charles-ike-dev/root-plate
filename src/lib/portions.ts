import type { Analysis, Nutrients } from "./schema";

/**
 * Portion maths for the results. Changing a portion rescales calories and nutrients
 * in the browser, without a new AI call.
 */

/** Portion multipliers the person can step through. */
export const PORTION_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

export const NUTRIENT_KEYS = [
  "protein",
  "carbs",
  "fat",
  "saturatedFat",
  "fiber",
  "sugar",
  "sodium",
] as const;

type Range = { low: number; high: number };

/** "350" when both ends round the same, otherwise "300–400". Calories show as ranges. */
export const kcalText = (r: Range) =>
  Math.round(r.low) === Math.round(r.high)
    ? `${Math.round(r.low)}`
    : `${Math.round(r.low)}–${Math.round(r.high)}`;

/** The next portion multiplier up (1) or down (-1), stopping at the ends. */
export function stepPortion(scale: number, dir: 1 | -1): number {
  const at = PORTION_STEPS.indexOf(scale);
  return PORTION_STEPS[Math.max(0, Math.min(PORTION_STEPS.length - 1, at + dir))];
}

/** The meal's calorie range with each food scaled; never below zero. */
export function scaledTotal(analysis: Analysis, scale: (i: number) => number): Range {
  const add = (end: keyof Range) =>
    Math.max(
      0,
      analysis.totalKcal[end] +
        analysis.foods.reduce((s, f, i) => s + f.kcal[end] * (scale(i) - 1), 0),
    );
  return { low: add("low"), high: add("high") };
}

/** The meal's nutrients with each food scaled, or null when a food has none. */
export function scaledNutrients(analysis: Analysis, scale: (i: number) => number) {
  if (!analysis.foods.every((f) => f.nutrients)) return null;
  return Object.fromEntries(
    NUTRIENT_KEYS.map((k) => [
      k,
      analysis.foods.reduce((s, f, i) => s + (f.nutrients?.[k] ?? 0) * scale(i), 0),
    ]),
  ) as Nutrients;
}
