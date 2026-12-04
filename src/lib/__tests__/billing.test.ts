import { describe, expect, it } from "vitest";
import {
  CREDIT_PACKS,
  CREDIT_RULES,
  CRYPTO_CURRENCIES,
  PAYMENT_METHODS,
  PAYPAL_READY,
  PAYPAL_RECURRING_READY,
  PLANS,
  PROVIDERS,
  PURCHASES,
  RENEWS,
  formatPrice,
  methodsFor,
  type CreditPack,
} from "@/lib/billing";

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

  it("keys each plan by its own id", () => {
    for (const [key, plan] of Object.entries(PLANS)) expect(plan.id).toBe(key);
  });

  it("lists packs smallest first, never charging more per credit for a bigger one", () => {
    const sizes = CREDIT_PACKS.map((p) => p.credits);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    const perCredit = CREDIT_PACKS.map((p) => p.price / p.credits);
    perCredit.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(perCredit[i]));
    expect(new Set(CREDIT_PACKS.map((p) => p.id)).size).toBe(CREDIT_PACKS.length);
  });

  it("keeps every amount a whole, positive number of cents", () => {
    const amounts: [string, number][] = [
      ...plans.flatMap((p): [string, number][] =>
        p.monthlyPrice === null
          ? []
          : [
              [`${p.id} monthly`, p.monthlyPrice],
              [`${p.id} yearly`, p.yearlyPrice],
            ],
      ),
      ...CREDIT_PACKS.map((p): [string, number] => [p.id, p.price]),
    ];
    for (const [name, cents] of amounts) {
      expect(Number.isInteger(cents), `${name}: ${cents} is not whole cents`).toBe(true);
      expect(cents, name).toBeGreaterThan(0);
      expect(() => formatPrice(cents), name).not.toThrow();
    }
  });

  it("counts credits in whole, positive numbers", () => {
    const counts: [string, number][] = [
      ...plans.map((p): [string, number] => [`${p.id} credits`, p.monthlyCredits]),
      ...CREDIT_PACKS.map((p): [string, number] => [`${p.id} credits`, p.credits]),
      ["perAnalysis", CREDIT_RULES.perAnalysis],
      ["guestFreeAnalyses", CREDIT_RULES.guestFreeAnalyses],
    ];
    for (const [name, n] of counts) {
      expect(Number.isInteger(n) && n > 0, `${name}: ${n}`).toBe(true);
    }
    for (const { id, historyLimit: n } of plans) {
      expect(n === null || (Number.isInteger(n) && n > 0), `${id} history: ${n}`).toBe(true);
    }
    const rollover = CREDIT_RULES.planCreditRolloverMonths;
    expect(Number.isInteger(rollover) && rollover >= 0, `rollover: ${rollover}`).toBe(true);
  });

  it("can't be changed at run time", () => {
    const config = [PLANS, ...plans, CREDIT_PACKS, ...CREDIT_PACKS, CREDIT_RULES, PROVIDERS];
    const lists = [CRYPTO_CURRENCIES, PAYMENT_METHODS, PURCHASES, ...Object.values(PURCHASES)];
    for (const value of [...config, ...lists, RENEWS]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
    expect(() => (CREDIT_PACKS as CreditPack[]).sort()).toThrow();
  });

  it("offers PayPal only once it's ready", () => {
    expect(PAYMENT_METHODS).toContain("card");
    expect(PAYMENT_METHODS.includes("paypal")).toBe(PAYPAL_READY);
    // Recurring PayPal does nothing without PayPal itself: switch both on together.
    if (PAYPAL_RECURRING_READY) expect(PAYPAL_READY).toBe(true);
    for (const m of PAYMENT_METHODS) expect(PROVIDERS[m]).toBeTruthy();
  });

  it("offers a way to pay for everything, and never a year that can't renew", () => {
    for (const purchase of ["monthly", "yearly", "pack"] as const) {
      expect(methodsFor(purchase).length, purchase).toBeGreaterThan(0);
    }
    for (const m of PAYMENT_METHODS) {
      if (!RENEWS[m]) expect(methodsFor("yearly")).not.toContain(m);
    }
  });

  it("formats prices in US dollars, refusing fractions of a cent", () => {
    expect(formatPrice(499)).toBe("$4.99");
    expect(formatPrice(4990)).toBe("$49.90");
    expect(() => formatPrice(499 * 0.85)).toThrow(RangeError);
    expect(() => formatPrice(-499)).toThrow(RangeError);
    expect(() => formatPrice(2 ** 53)).toThrow(RangeError);
    expect(formatPrice(-0)).toBe("$0.00");
    expect(formatPrice(5)).toBe("$0.05");
    expect(formatPrice(9007199254739993)).toBe("$90,071,992,547,399.93");
  });
});
