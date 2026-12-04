import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { AnalysisSchema } from "@/lib/schema";
import * as schema from "@/db/schema";

/** The sample person the seed adds (a .test address, so it never reaches anyone). */
export const SAMPLE_EMAIL = "sample@rootplate.test";

/**
 * Sample data for local development (`npm run db:seed`): one person with a saved meal,
 * and an approved and a pending correction. Safe to run again: it adds nothing that's
 * already there. Never run it against the live database.
 */
export async function seed(db: PgDatabase<PgQueryResultHKT, typeof schema>) {
  // Checked against the schema the AI's answers are, so the sample is a real result.
  const analysis = AnalysisSchema.parse({
    notFood: false,
    foods: [
      {
        name: "Harira",
        confidence: "high",
        portion: { description: "1 medium bowl", grams: 350 },
        ingredients: [
          { name: "Lentils", grams: 60, kcal: 200 },
          { name: "Tomatoes", grams: 120, kcal: 25 },
        ],
        kcal: { low: 280, high: 360 },
        nutrients: {
          protein: 18,
          carbs: 45,
          fat: 6,
          saturatedFat: 1,
          fiber: 9,
          sugar: 7,
          sodium: 800,
        },
      },
    ],
    totalKcal: { low: 280, high: 360 },
    health: { score: 8, verdict: "A filling, fibre-rich soup.", pros: ["High in fibre"], cons: [] },
    compatibility: { verdict: "good", notes: [] },
    pairings: { compatible: [], incompatible: [] },
  });

  await db
    .insert(schema.users)
    .values({ email: SAMPLE_EMAIL, name: "Sample" })
    .onConflictDoNothing();
  const [user] = await db.select().from(schema.users).where(schema.byEmail(SAMPLE_EMAIL));
  const added = { meals: 0, corrections: 0 };
  const saved = await db.select().from(schema.meals).where(eq(schema.meals.userId, user.id));
  if (!saved.length) {
    await db.insert(schema.meals).values({
      userId: user.id,
      analysis,
      name: "Harira",
      caloriesLow: analysis.totalKcal.low,
      caloriesHigh: analysis.totalKcal.high,
      healthScore: analysis.health.score,
    });
    added.meals = 1;
  }
  // Only into an empty table: corrections already there (people's own) are left alone.
  const corrections = await db.select().from(schema.corrections);
  if (!corrections.length) {
    const sample = [
      {
        original: "Tomato soup",
        corrected: "Harira",
        context: "red soup",
        status: "approved" as const,
      },
      { original: "Pancake", corrected: "Msemen", context: "square flatbread" },
    ];
    await db.insert(schema.corrections).values(sample);
    added.corrections = sample.length;
  }
  return added;
}
