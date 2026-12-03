import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, CREDIT_RULES, PLANS, formatPrice } from "@/lib/billing";

describe("billing configuration", () => {
  it("has the design's numbers", () => {
    expect(PLANS.free).toMatchObject({ monthlyCredits: 5, monthlyPrice: null });
    expect(PLANS.plus).toMatchObject({ monthlyCredits: 100, monthlyPrice: 499, yearlyPrice: 4990 });
    expect(CREDIT_PACKS.map((p) => [p.credits, p.price])).toEqual([
      [20, 299],
      [50, 599],
      [120, 1199],
    ]);
    expect(CREDIT_RULES.perAnalysis).toBe(1);
  });

  it("stays consistent when the numbers change", () => {
    const plus = PLANS.plus;
    // A year costs less than twelve months.
    expect(plus.yearlyPrice!).toBeLessThan(plus.monthlyPrice! * 12);
    // Bigger packs never cost more per credit.
    const perCredit = CREDIT_PACKS.map((p) => p.price / p.credits);
    perCredit.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(perCredit[i]));
    // Pack ids are unique, and every amount is a whole, positive number of cents.
    expect(new Set(CREDIT_PACKS.map((p) => p.id)).size).toBe(CREDIT_PACKS.length);
    for (const n of [plus.monthlyPrice!, plus.yearlyPrice!, ...CREDIT_PACKS.map((p) => p.price)]) {
      expect(Number.isInteger(n) && n > 0).toBe(true);
    }
  });

  it("formats prices in US dollars", () => {
    expect(formatPrice(499)).toBe("$4.99");
    expect(formatPrice(4990)).toBe("$49.90");
  });
});
