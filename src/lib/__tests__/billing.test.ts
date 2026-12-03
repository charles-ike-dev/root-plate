import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, CREDIT_RULES, PLANS, formatPrice } from "@/lib/billing";

// Rules the numbers must keep, whatever they are: a price change touches billing.ts only.
describe("billing configuration", () => {
  const plans = Object.values(PLANS);

  it("gives every plan credits, and every paid plan a cheaper year", () => {
    for (const plan of plans) {
      expect(plan.monthlyCredits).toBeGreaterThan(0);
      if (plan.monthlyPrice === null) continue;
      expect(plan.yearlyPrice).toBeLessThan(plan.monthlyPrice * 12);
    }
    expect(plans.some((p) => p.monthlyPrice === null)).toBe(true); // a free plan exists
  });

  it("never charges more per credit for a bigger pack", () => {
    const bySize = [...CREDIT_PACKS].sort((a, b) => a.credits - b.credits);
    const perCredit = bySize.map((p) => p.price / p.credits);
    perCredit.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(perCredit[i]));
    expect(new Set(CREDIT_PACKS.map((p) => p.id)).size).toBe(CREDIT_PACKS.length);
  });

  it("keeps every amount a whole, positive number of cents", () => {
    const amounts = [
      ...plans.flatMap((p) => (p.monthlyPrice === null ? [] : [p.monthlyPrice, p.yearlyPrice])),
      ...CREDIT_PACKS.map((p) => p.price),
    ];
    for (const n of amounts) expect(Number.isInteger(n) && n > 0).toBe(true);
    expect(CREDIT_RULES.perAnalysis).toBeGreaterThan(0);
  });

  it("formats prices in US dollars", () => {
    expect(formatPrice(499)).toBe("$4.99");
    expect(formatPrice(4990)).toBe("$49.90");
  });
});
