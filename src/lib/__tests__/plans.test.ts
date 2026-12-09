import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, CREDIT_RULES, PLANS, formatPrice, methodsFor } from "@/lib/billing";
import { packsNote, paymentMethodsText, planCards, pricingIntro } from "@/lib/plans";
import { MEALS_HISTORY_READY, RESULTS_SHARING_READY, WEEKLY_SUMMARY_READY } from "@/lib/site";

/* The plans as people read them (ROO-116): every number comes from billing.ts. */

describe("plan cards", () => {
  it("show billing.ts's names, prices and credits, Free first", () => {
    const [free, plus] = planCards(true);
    expect(free).toMatchObject({
      id: "free",
      name: PLANS.free.name,
      price: "$0",
      per: "for ever",
      credits: "5 credits every month",
    });
    expect(plus).toMatchObject({
      id: "plus",
      name: PLANS.plus.name,
      price: formatPrice(PLANS.plus.monthlyPrice!),
      per: "a month",
      credits: "100 credits every month",
      featured: true,
    });
    expect(plus.price).toBe("$4.99"); // in US dollars
    // "Most popular" only once Plus can be bought.
    expect(plus.badge).toBeUndefined();
    expect(planCards(true, true)[1].badge).toBe("Most popular");
    expect(planCards(false, true)[1].badge).toBeUndefined();
  });

  it("take Plus's history from its rules, and the rollover (every plan's) from the credit rules", () => {
    const [free, plus] = planCards(true);
    expect(PLANS.plus.historyLimit).toBe(null);
    const unlimited = plus.benefits.some((b) => b.startsWith("Unlimited My meals history"));
    expect(unlimited).toBe(MEALS_HISTORY_READY);
    expect(CREDIT_RULES.planCreditRolloverMonths).toBe(1);
    // On Free, which Plus's "Everything in Free" carries over.
    expect(free.benefits).toContain("Unused credits roll over for one month");
    expect(plus.benefits).toContain("Everything in Free");
  });

  it("promise emailing, sharing and the weekly summary only once they exist", () => {
    const [free, plus] = planCards(true);
    expect(free.benefits.includes("Email and share your results")).toBe(RESULTS_SHARING_READY);
    expect(plus.benefits.includes("Weekly summary of what you eat")).toBe(WEEKLY_SUMMARY_READY);
  });
});

describe("before accounts exist", () => {
  it("Free offers what a guest gets, and says its monthly credits come with an account", () => {
    const free = planCards(false)[0];
    expect(free.credits).toBe("Your first meal free, no account needed");
    expect(free.per).toBe("to try");
    expect(free.benefits).toContain("5 credits every month with a free account, coming soon");
    expect(free.benefits.join(" ")).not.toMatch(/roll over/);
    // Plus names what it shares and the rollover itself, as "Everything in Free" would take
    // in Free's coming-soon credits.
    const plus = planCards(false)[1].benefits;
    expect(plus).toContain("Unused credits roll over for one month");
    expect(plus).toContain("Photo and question analysis");
    expect(plus).not.toContain("Everything in Free");
  });
});

describe("the notes", () => {
  it("name the cheapest pack, and only the ways to pay checkout offers", () => {
    const cheapest = Math.min(...CREDIT_PACKS.map((p) => p.price));
    const pay = paymentMethodsText(methodsFor("pack"));
    expect(packsNote(true)).toBe(
      `Need a few more? Credit packs start at ${formatPrice(cheapest)} and never expire. Pay by ${pay}.`,
    );
    // Before accounts exist, packs can't be bought yet: the note says they're coming.
    expect(packsNote(false, false)).toBe(
      `Coming with accounts: credit packs from ${formatPrice(cheapest)} that never expire, paid by ${pay}.`,
    );
    // Accounts but no checkout yet: only "soon".
    expect(packsNote(false, true)).toBe(
      `Coming soon: credit packs from ${formatPrice(cheapest)} that never expire, paid by ${pay}.`,
    );
    // Today: no PayPal until it's confirmed on the Stripe account.
    expect(paymentMethodsText(methodsFor("pack"))).toBe("card or crypto");
    expect(paymentMethodsText(["card", "paypal", "crypto"])).toBe("card, PayPal or crypto");
    expect(paymentMethodsText(["card"])).toBe("card");
  });

  it("say what an analysis costs and that the first is free", () => {
    expect(pricingIntro(true)).toBe(
      "Each meal analysis uses 1 credit. Try your first meal free, with no account.",
    );
    expect(pricingIntro(false)).toBe(
      "Try it free now, with no account. Once accounts open, each meal analysis uses 1 credit.",
    );
  });
});

describe("the landing page's other promises", () => {
  it("follow the guest rules: free before accounts, the first meal free with them", async () => {
    const { freeTryLine, accountAnswer } = await import("@/lib/plans");
    expect(freeTryLine(false)).toBe("It takes about a minute, and it’s free.");
    expect(freeTryLine(true)).toBe("It takes about a minute, and your first analysis is free.");
    expect(accountAnswer(false)).toContain("without an account today");
    expect(accountAnswer(true)).toBe(
      "Not for your first meal. You can analyse one meal free without an account, to see how it works. After that, a free account gives you 5 credits every month.",
    );
  });
});
