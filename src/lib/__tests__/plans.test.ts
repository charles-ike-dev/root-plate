import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, CREDIT_RULES, PLANS, formatPrice } from "@/lib/billing";
import { packsNote, paymentMethodsText, planCards, pricingIntro } from "@/lib/plans";

/* The plans as people read them (ROO-116): every number comes from billing.ts. */

describe("plan cards", () => {
  it("show billing.ts's names, prices and credits, Free first", () => {
    const [free, plus] = planCards();
    expect(free).toMatchObject({
      id: "free",
      name: PLANS.free.name,
      price: "$0",
      per: "for ever",
      credits: `${PLANS.free.monthlyCredits} credits every month`,
    });
    expect(plus).toMatchObject({
      id: "plus",
      name: PLANS.plus.name,
      price: formatPrice(PLANS.plus.monthlyPrice!),
      per: "a month",
      credits: `${PLANS.plus.monthlyCredits} credits every month`,
      badge: "Most popular",
    });
    expect(plus.price).toBe("$4.99"); // in US dollars
  });

  it("take Plus's history and rollover from its rules", () => {
    const plus = planCards()[1];
    expect(PLANS.plus.historyLimit).toBe(null);
    expect(plus.benefits).toContain("Unlimited My meals history");
    expect(CREDIT_RULES.planCreditRolloverMonths).toBe(1);
    expect(plus.benefits).toContain("Unused credits roll over for one month");
  });

  it("promise emailing and sharing only once they exist", () => {
    expect(planCards()[0].benefits.join(" ")).not.toMatch(/share/i);
  });
});

describe("the notes", () => {
  it("name the cheapest pack, and only the ways to pay checkout offers", () => {
    const cheapest = Math.min(...CREDIT_PACKS.map((p) => p.price));
    expect(packsNote()).toBe(
      `Need a few more? Credit packs start at ${formatPrice(cheapest)} and never expire. Pay by card or crypto.`,
    );
    expect(paymentMethodsText(["card", "paypal", "crypto"])).toBe("card, PayPal or crypto");
    expect(paymentMethodsText(["card"])).toBe("card");
  });

  it("say what an analysis costs and that the first is free", () => {
    expect(pricingIntro()).toBe(
      "Each meal analysis uses 1 credit. Try your first meal free, with no account.",
    );
  });
});
