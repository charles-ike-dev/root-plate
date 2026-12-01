import type { Page, Request } from "@playwright/test";
import type { Analysis, Detection } from "../src/lib/schema";

/** Saved answers that match the schemas in src/lib/schema.ts. */
export const detection: Detection = {
  isFood: true,
  foods: [
    { name: "Harira", confidence: "high" },
    { name: "Dates", confidence: "medium" },
  ],
  description: "A bowl of tomato and lentil soup with a few dates on the side.",
};

export function analysisFor(names: string[] = ["Harira"]): Analysis {
  return {
    notFood: false,
    foods: names.map((name) => ({
      name,
      confidence: "high" as const,
      portion: { description: "1 bowl", grams: 350 },
      ingredients: [
        { name: "Lentils", grams: 60, kcal: 200 },
        { name: "Tomatoes", grams: 120, kcal: 25 },
      ],
      kcal: { low: 300, high: 400 },
      nutrients: {
        protein: 15,
        carbs: 40,
        fat: 8,
        saturatedFat: 2,
        fiber: 9,
        sugar: 6,
        sodium: 800,
      },
    })),
    totalKcal: { low: 300 * names.length, high: 400 * names.length },
    health: {
      score: 8,
      verdict: "A filling, high-fibre soup.",
      pros: ["High in fibre"],
      cons: ["Quite salty"],
    },
    compatibility: { verdict: "good", notes: ["Lentils and tomatoes work well together."] },
    pairings: {
      compatible: [{ item: "Lemon", reason: "Vitamin C helps iron absorption." }],
      incompatible: [{ item: "Black tea", reason: "Tannins reduce iron absorption." }],
    },
  };
}

type Reply = { status?: number; json: unknown };

/**
 * Fakes the three API routes. Each route takes a list of replies used in order
 * (the last one repeats). Every request is recorded for assertions.
 */
export async function fakeApi(
  page: Page,
  replies: { describe?: Reply[]; analyze?: Reply[]; corrections?: Reply[] } = {},
) {
  const calls: Record<"describe" | "analyze" | "corrections", Request[]> = {
    describe: [],
    analyze: [],
    corrections: [],
  };
  const defaults: Record<keyof typeof calls, Reply[]> = {
    describe: [{ json: { detection } }],
    analyze: [{ json: { analysis: analysisFor() } }],
    corrections: [{ json: { saved: 1 } }],
  };
  for (const name of ["describe", "analyze", "corrections"] as const) {
    const list = replies[name] ?? defaults[name];
    await page.route(`**/api/${name}`, async (route) => {
      calls[name].push(route.request());
      const reply = list[Math.min(calls[name].length - 1, list.length - 1)];
      await route.fulfill({ status: reply.status ?? 200, json: reply.json });
    });
  }
  return calls;
}
