import {
  CREDIT_PACKS,
  CREDIT_RULES,
  PAYMENT_METHODS,
  PLANS,
  formatPrice,
  type PaymentMethod,
  type Plan,
  type PlanId,
} from "./billing";
import { RESULTS_SHARING_READY } from "./site";

/**
 * The plans as people read them (ROO-116 · 56.3): name, price, credits and benefits, built
 * from billing.ts, so the landing page's Pricing block and the in-app Plans and credits
 * page (ticket 47) say the same and follow any price change. Prices are US dollars.
 */
export type PlanCard = {
  id: PlanId;
  name: string;
  /** "$0" or "$4.99". */
  price: string;
  /** "for ever" or "a month". */
  per: string;
  /** "5 credits every month". */
  credits: string;
  benefits: string[];
  /** A badge, such as "Most popular". */
  badge?: string;
};

const months = (n: number) => (n === 1 ? "one month" : `${n} months`);

/** What each plan gives, beyond its credits, from its rules where billing.ts has them. */
function benefits(plan: Plan): string[] {
  if (plan.id === "free") {
    return [
      "Photo and question analysis",
      "Health score, compatibility and pairings",
      // Only once results can be emailed and shared (44.1, 45.1).
      ...(RESULTS_SHARING_READY ? ["Email and share your results"] : []),
    ];
  }
  return [
    "Everything in Free",
    plan.historyLimit === null
      ? "Unlimited My meals history"
      : `My meals keeps your last ${plan.historyLimit} meals`,
    "Weekly summary of what you eat",
    `Unused credits roll over for ${months(CREDIT_RULES.planCreditRolloverMonths)}`,
  ];
}

export function planCards(): PlanCard[] {
  return [PLANS.free, PLANS.plus].map((plan) => ({
    id: plan.id,
    name: plan.name,
    // A free plan reads "$0", not "$0.00".
    price: plan.monthlyPrice === null ? "$0" : formatPrice(plan.monthlyPrice),
    per: plan.monthlyPrice === null ? "for ever" : "a month",
    credits: `${plan.monthlyCredits} credits every month`,
    benefits: benefits(plan),
    ...(plan.id === "plus" ? { badge: "Most popular" } : {}),
  }));
}

const METHOD_NAMES: Record<PaymentMethod, string> = {
  card: "card",
  paypal: "PayPal",
  crypto: "crypto",
};

/** "card, PayPal or crypto": the ways to pay checkout offers today. */
export function paymentMethodsText(methods = PAYMENT_METHODS): string {
  const names = methods.map((m) => METHOD_NAMES[m]);
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** The line under the plans: the cheapest credit pack, and how to pay. */
export function packsNote(): string {
  const cheapest = Math.min(...CREDIT_PACKS.map((p) => p.price));
  const expiry = CREDIT_RULES.packCreditsExpire ? "" : " and never expire";
  return `Need a few more? Credit packs start at ${formatPrice(cheapest)}${expiry}. Pay by ${paymentMethodsText()}.`;
}

/** The line under the heading: what an analysis costs, and the free try. */
export function pricingIntro(): string {
  const n = CREDIT_RULES.perAnalysis;
  const free =
    CREDIT_RULES.guestFreeAnalyses === 1
      ? "your first meal"
      : `your first ${CREDIT_RULES.guestFreeAnalyses} meals`;
  return `Each meal analysis uses ${n} credit${n === 1 ? "" : "s"}. Try ${free} free, with no account.`;
}
