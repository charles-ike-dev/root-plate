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
  /** What follows the price: "a month", "for ever", or before accounts "to try" or "with an account". */
  per: string;
  /** "5 credits every month". */
  credits: string;
  benefits: string[];
  /** The plan the design leads with (Plus): its card gets the brand border. */
  featured: boolean;
  /** "Most popular", once the plan can be bought (a claim the page can't make before). */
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
          ? // Said against Free's limit, so "Everything in Free" doesn't include it.
            PLANS.free.historyLimit === null
            ? "Unlimited My meals history"
            : `Unlimited My meals history, not just the last ${PLANS.free.historyLimit}`
          : `My meals keeps your last ${plan.historyLimit} meals`,
      ];

/**
 * What each plan gives, beyond its credits, from its rules where billing.ts has them.
 * `guestOnly`: Free is shown as a guest's offer (no accounts yet), which changes both
 * cards: Free loses what needs an account, and Plus names what it shares with Free
 * rather than "Everything in Free" (which would take in Free's "coming soon" credits).
 */
function benefits(plan: Plan, guestOnly = false): string[] {
  const shared = [
    "Photo and question analysis",
    "Health score, compatibility and pairings",
    // Only once results can be emailed and shared (44.1, 45.1).
    ...(RESULTS_SHARING_READY ? ["Email and share your results"] : []),
  ];
  if (plan.id === "free") {
    return [
      ...shared,
      // A guest saves nothing and has no monthly credits: no history, nothing rolls over.
      ...(guestOnly ? [] : history(plan)),
      // Every plan's monthly credits roll over (the terms say so too); Figma had it on Plus.
      ...(guestOnly ? [] : rollover()),
    ];
  }
  return [
    ...(guestOnly ? shared : ["Everything in Free"]),
    ...history(plan),
    // While Free shows the guest's offer, "Everything in Free" doesn't carry the rollover.
    ...(guestOnly ? rollover() : []),
    ...(WEEKLY_SUMMARY_READY ? ["Weekly summary of what you eat"] : []),
  ];
}

/** "5 credits every month" (or "1 credit"). */
export const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"} every month`;

/** "your first meal" or "your first 3 meals" (`n` at least 1). */
const firstMeals = (n: number) => (n === 1 ? "your first meal" : `your first ${n} meals`);

/**
 * The closing call to action's promise: before accounts there is no limit yet, so it's
 * free; with them, the guest's free try (if any) from billing.ts.
 */
export function freeTryLine(accounts = SIGN_UP_READY): string {
  const guest = CREDIT_RULES.guestFreeAnalyses;
  if (!accounts) return "It takes about a minute, and it’s free.";
  if (guest < 1) return "It takes about a minute.";
  return `It takes about a minute, and ${guest === 1 ? "your first analysis is" : `your first ${guest} analyses are`} free.`;
}

/** The FAQ's "Do I need an account?", from the same rules as the cards. */
export function accountAnswer(accounts = SIGN_UP_READY): string {
  const monthly = credits(PLANS.free.monthlyCredits);
  if (!accounts) {
    return `No. You can analyse a meal without an account today. Free accounts, with ${monthly}, are coming soon.`;
  }
  const guest = CREDIT_RULES.guestFreeAnalyses;
  if (guest < 1) return `Yes. A free account gives you ${monthly}.`;
  const free = firstMeals(guest);
  return `Not for ${free}. You can analyse ${guest === 1 ? "one meal" : `${guest} meals`} free without an account, to see how it works. After that, a free account gives you ${monthly}.`;
}

/**
 * The cards. Until accounts exist (`accounts`, SIGN_UP_READY), Free gives what a guest
 * gets today (the free first meal), and says its monthly credits come with an account.
 */
export function planCards(accounts = SIGN_UP_READY, buying = BUYING_READY): PlanCard[] {
  return [PLANS.free, PLANS.plus].map((plan) => {
    const guest = CREDIT_RULES.guestFreeAnalyses;
    // Without accounts, Free offers only what a guest gets (if anything).
    const guestOnly = plan.id === "free" && !accounts;
    const comingCredits = `${credits(plan.monthlyCredits)} with a free account, coming soon`;
    return {
      id: plan.id,
      name: plan.name,
      // A free plan reads "$0", not "$0.00".
      price: plan.monthlyPrice === null ? wholeAmount.format(0) : formatPrice(plan.monthlyPrice),
      // A guest gets a try, not free use for ever.
      per:
        plan.monthlyPrice !== null
          ? "a month"
          : !guestOnly
            ? "for ever"
            : guest > 0
              ? "to try"
              : "with an account",
      credits: !guestOnly
        ? credits(plan.monthlyCredits)
        : guest > 0
          ? `${guest === 1 ? "Your first meal" : `Your first ${guest} meals`} free, no account needed`
          : comingCredits,
      benefits: guestOnly
        ? // The account's monthly credits, said once: here, or (with no free try) above.
          [...benefits(plan, true), ...(guest > 0 ? [comingCredits] : [])]
        : // Plus states the rollover itself while Free is shown as a guest's offer.
          benefits(plan, plan.id === "plus" && !accounts),
      featured: plan.id === "plus",
      ...(plan.id === "plus" && accounts && buying ? { badge: "Most popular" } : {}),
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
export function pricingIntro(accounts = SIGN_UP_READY): string {
  const n = CREDIT_RULES.perAnalysis;
  const per = `${n} credit${n === 1 ? "" : "s"}`;
  // Before accounts there are no credits (nor a guest limit) yet: say when they start.
  if (!accounts) {
    const later = `Once accounts open, each meal analysis uses ${per}.`;
    return CREDIT_RULES.guestFreeAnalyses > 0
      ? `Try it free now, with no account. ${later}`
      : later;
  }
  const cost = `Each meal analysis uses ${per}.`;
  const guest = CREDIT_RULES.guestFreeAnalyses;
  if (guest < 1) return cost;
  const free = guest === 1 ? "your first meal" : `your first ${guest} meals`;
  return `${cost} Try ${free} free, with no account.`;
}
