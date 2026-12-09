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
  CHECKOUT_READY,
  SIGN_UP_READY,
  WEEKLY_SUMMARY_READY,
} from "./site";

/** Whether plans and packs can be bought: an account to buy with, and checkout. */
export const BUYING_READY = SIGN_UP_READY && CHECKOUT_READY;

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
function benefits(plan: Plan, guestOnly = false): string[] {
  if (plan.id === "free") {
    return [
      "Photo and question analysis",
      "Health score, compatibility and pairings",
      // Only once results can be emailed and shared (44.1, 45.1).
      ...(RESULTS_SHARING_READY ? ["Email and share your results"] : []),
      ...history(plan),
      // Every plan's monthly credits roll over (the terms say so too); Figma had it on Plus.
      // A guest has no monthly credits, so nothing rolls over.
      ...(guestOnly ? [] : rollover()),
    ];
  }
  return [
    "Everything in Free",
    ...history(plan),
    ...(WEEKLY_SUMMARY_READY ? ["Weekly summary of what you eat"] : []),
  ];
}

const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"} every month`;

/**
 * The cards. Until accounts exist (`accounts`, SIGN_UP_READY), Free gives what a guest
 * gets today (the free first meal), and says its monthly credits come with an account.
 */
export function planCards(accounts = SIGN_UP_READY): PlanCard[] {
  return [PLANS.free, PLANS.plus].map((plan) => {
    const guest = CREDIT_RULES.guestFreeAnalyses;
    // Without accounts, and with a free try to offer.
    const guestOnly = plan.id === "free" && !accounts && guest > 0;
    return {
      id: plan.id,
      name: plan.name,
      // A free plan reads "$0", not "$0.00".
      price: plan.monthlyPrice === null ? wholeAmount.format(0) : formatPrice(plan.monthlyPrice),
      // A guest gets a try, not free use for ever.
      per: plan.monthlyPrice === null ? (guestOnly ? "to try" : "for ever") : "a month",
      credits: guestOnly
        ? `${guest === 1 ? "Your first meal" : `Your first ${guest} meals`} free, no account needed`
        : credits(plan.monthlyCredits),
      benefits: guestOnly
        ? [
            ...benefits(plan, true),
            `${credits(plan.monthlyCredits)} with a free account, coming soon`,
          ]
        : benefits(plan),
      ...(plan.id === "plus" ? { badge: "Most popular" } : {}),
    };
  });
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
 * none). Packs are bought with an account at checkout, so until both exist it says they're
 * coming.
 */
export function packsNote(ready = BUYING_READY, accounts = SIGN_UP_READY): string {
  const methods = methodsFor("pack");
  if (!CREDIT_PACKS.length || !methods.length) return "";
  const from = formatPrice(Math.min(...CREDIT_PACKS.map((p) => p.price)));
  const pay = paymentMethodsText(methods);
  if (!ready) {
    const lasting = CREDIT_RULES.packCreditsExpire ? "" : " that never expire";
    // What's missing: accounts, or (with accounts) only checkout.
    const when = accounts ? "Coming soon" : "Coming with accounts";
    return `${when}: credit packs from ${from}${lasting}, paid by ${pay}.`;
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
