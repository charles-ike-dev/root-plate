import {
  CREDIT_PACKS,
  CURRENCY,
  CREDIT_RULES,
  PAYMENT_METHODS,
  PLANS,
  formatPrice,
  methodsFor,
  type PaymentMethod,
  type Plan,
  type PlanId,
} from "./billing";
import {
  MEALS_HISTORY_READY,
  RESULTS_SHARING_READY,
  SIGN_UP_READY,
  WEEKLY_SUMMARY_READY,
} from "./site";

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

/** A whole amount in the billing currency, without cents: "$0". */
const wholeAmount = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 0,
});

const months = (n: number) => (n === 1 ? "one month" : `${n} months`);

/** The rollover line, if unused credits roll over at all. */
const rollover = () => {
  const n = CREDIT_RULES.planCreditRolloverMonths;
  return n > 0 ? [`Unused credits roll over for ${months(n)}`] : [];
};

/** The plan's My meals history, once My meals exists. */
const history = (plan: Plan) =>
  !MEALS_HISTORY_READY
    ? []
    : [
        plan.historyLimit === null
          ? "Unlimited My meals history"
          : `My meals keeps your last ${plan.historyLimit} meals`,
      ];

/** What each plan gives, beyond its credits, from its rules where billing.ts has them. */
function benefits(plan: Plan): string[] {
  if (plan.id === "free") {
    return [
      "Photo and question analysis",
      "Health score, compatibility and pairings",
      // Only once results can be emailed and shared (44.1, 45.1).
      ...(RESULTS_SHARING_READY ? ["Email and share your results"] : []),
      ...history(plan),
      // Every plan's monthly credits roll over (the terms say so too); Figma had it on Plus.
      ...rollover(),
    ];
  }
  return [
    "Everything in Free",
    ...history(plan),
    ...(WEEKLY_SUMMARY_READY ? ["Weekly summary of what you eat"] : []),
  ];
}

export function planCards(): PlanCard[] {
  return [PLANS.free, PLANS.plus].map((plan) => ({
    id: plan.id,
    name: plan.name,
    // A free plan reads "$0", not "$0.00".
    price: plan.monthlyPrice === null ? wholeAmount.format(0) : formatPrice(plan.monthlyPrice),
    per: plan.monthlyPrice === null ? "for ever" : "a month",
    credits: `${plan.monthlyCredits} credit${plan.monthlyCredits === 1 ? "" : "s"} every month`,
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
export function paymentMethodsText(methods: readonly PaymentMethod[] = PAYMENT_METHODS): string {
  const names = methods.map((m) => METHOD_NAMES[m]);
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/**
 * The line under the plans: the cheapest credit pack, and how to pay for one ("" if
 * none). Packs are bought with an account, so until sign-up exists it says they're coming.
 */
export function packsNote(ready = SIGN_UP_READY): string {
  const methods = methodsFor("pack");
  if (!CREDIT_PACKS.length || !methods.length) return "";
  const from = formatPrice(Math.min(...CREDIT_PACKS.map((p) => p.price)));
  const pay = paymentMethodsText(methods);
  if (!ready) {
    const lasting = CREDIT_RULES.packCreditsExpire ? "" : " that never expire";
    return `Coming with accounts: credit packs from ${from}${lasting}, paid by ${pay}.`;
  }
  const expiry = CREDIT_RULES.packCreditsExpire ? "" : " and never expire";
  return `Need a few more? Credit packs start at ${from}${expiry}. Pay by ${pay}.`;
}

/** The line under the heading: what an analysis costs, and the free try. */
export function pricingIntro(): string {
  const n = CREDIT_RULES.perAnalysis;
  const cost = `Each meal analysis uses ${n} credit${n === 1 ? "" : "s"}.`;
  const guest = CREDIT_RULES.guestFreeAnalyses;
  if (guest < 1) return cost;
  const free = guest === 1 ? "your first meal" : `your first ${guest} meals`;
  return `${cost} Try ${free} free, with no account.`;
}
