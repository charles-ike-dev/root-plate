import { expect, type Page, type Request } from "@playwright/test";
import type { Analysis, Detection } from "@/lib/schema";

/** The admin key the browser tests' server gets (playwright.config.ts). */
export const E2E_ADMIN_KEY = "e2e-admin-key-0123456789-abcdefghijklmn";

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

/**
 * Picks a photo with the plain upload input, once the page has hydrated: a file chosen
 * before React is listening would be lost. Takes a path or a file payload.
 */
export async function pickPhoto(page: Page, file: Parameters<Page["setInputFiles"]>[1]) {
  await expect(page.locator("main[data-ready]")).toBeAttached();
  await page.locator('input[type="file"]:not([capture])').setInputFiles(file);
}

/** Answers every question with the given choices or text, then opens Review. */
export async function answerQuestions(page: Page) {
  // Single-choice questions are radio groups, multiple-choice ones checkbox groups.
  const choose = (name: string) =>
    page
      .getByRole("radio", { name, exact: true })
      .or(page.getByRole("checkbox", { name, exact: true }))
      .click();
  const next = () => page.getByRole("button", { name: /^(Next|Skip|Review answers)$/ }).click();

  await choose("Dinner");
  await next();
  await page.getByRole("textbox", { name: "What is the dish called?" }).fill("Harira");
  await next();
  await choose("Beans or lentils");
  await next();
  await choose("Bread");
  await next();
  await choose("Tomatoes");
  await next();
  await choose("Stewed");
  await next();
  await choose("Olive oil");
  await next();
  await choose("Medium");
  await next();
  await choose("Tea");
  await next();
  await next(); // the last question ("Anything else?") is optional
}
