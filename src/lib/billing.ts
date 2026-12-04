/**
 * Plans, prices, credits and their rules: the one place these numbers live (ROO-86 · 01).
 * The billing pages, checkout and the credit ledger read them from here, so a price
 * change is a change to this file only.
 *
 * Today's values are the design's placeholders, used in test mode until the owner
 * confirms them (see the comment on ROO-86). Prices are in US dollars, in cents.
 * Everything here is frozen (read-only in the types and at run time): copy a list
 * before sorting it.
 */

export const CURRENCY = "usd";

/**
 * Who takes the payments: Stripe for cards and PayPal (subscriptions and packs), and
 * CoinGate for crypto, which has no recurring payments, so a crypto plan is paid one
 * month at a time with a reminder. (Coinbase Commerce closed in March 2026, and Coinbase
 * Business takes only US and Singapore companies.) Their keys come from the environment
 * (.env.example), never from here.
 *
 * PayPal through Stripe depends on where the business is registered and on Stripe
 * enabling it (recurring PayPal payments especially): confirm it on the account before
 * the checkout tickets (48, 49) offer it.
 */
export const PROVIDERS = frozen({
  card: "stripe",
  paypal: "stripe",
  crypto: "coingate",
} as const);

/** False until PayPal is confirmed on the Stripe account. */
export const PAYPAL_READY = false;

export type PaymentMethod = keyof typeof PROVIDERS;

/** The ways to pay that checkout offers, in order: PayPal only once it's ready. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = frozen(
  (["card", "paypal", "crypto"] as const).filter((m) => m !== "paypal" || PAYPAL_READY),
);

/** The cryptocurrencies a crypto payment can use. */
export const CRYPTO_CURRENCIES = frozen(["BTC", "ETH", "USDC"] as const);

export type PlanId = "free" | "plus";

/** A plan is free (no prices) or paid (both a monthly and a yearly price, in cents). */
export type Plan = {
  readonly id: PlanId;
  readonly name: string;
  /** Credits given each month. */
  readonly monthlyCredits: number;
  /** How many saved meals My meals keeps; null for no limit. */
  readonly historyLimit: number | null;
} & (
  | { readonly monthlyPrice: null; readonly yearlyPrice: null }
  | { readonly monthlyPrice: number; readonly yearlyPrice: number }
);

/** Freezes a value and everything in it, so no request can change prices for the next. */
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) frozen(v);
    if (!Object.isFrozen(value)) Object.freeze(value);
  }
  return value;
}

export const PLANS: Readonly<Record<PlanId, Plan>> = frozen({
  free: {
    id: "free",
    name: "Free",
    monthlyCredits: 5,
    monthlyPrice: null,
    yearlyPrice: null,
    historyLimit: 10,
  },
  plus: {
    id: "plus",
    name: "Plus",
    monthlyCredits: 100,
    monthlyPrice: 499,
    yearlyPrice: 4990,
    historyLimit: null,
  },
});

/** One-off credit packs, in cents, smallest first. */
const PACKS = [
  { id: "pack-20", credits: 20, price: 299 },
  { id: "pack-50", credits: 50, price: 599 },
  { id: "pack-120", credits: 120, price: 1199 },
] as const;

/** A pack's id, taken from the list itself so the two can't drift apart. */
export type CreditPackId = (typeof PACKS)[number]["id"];

export type CreditPack = {
  readonly id: CreditPackId;
  readonly credits: number;
  readonly price: number;
};

export const CREDIT_PACKS: readonly CreditPack[] = frozen(PACKS);

export const CREDIT_RULES = frozen({
  /** Credits one analysis costs. */
  perAnalysis: 1,
  /** Sending a corrected food name costs nothing. */
  correctionsFree: true,
  /**
   * Re-analysing a result with corrected food names costs nothing. "The same meal"
   * must be a result the server issued (its own analysis id, not the browser's meal
   * id), with a cap on free re-runs: the credit ledger (ticket 46) decides both.
   */
  reanalysisFree: true,
  /** Unused monthly plan credits carry over this many months, then lapse. */
  planCreditRolloverMonths: 1,
  /** Pack credits never expire. */
  packCreditsExpire: false,
  /** A guest (no account) gets one free analysis per device (ticket 38). */
  guestFreeAnalyses: 1,
} as const);

const priceFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: CURRENCY });

/**
 * A price in whole cents as people read it: 499 → "$4.99". Callers pass whole cents
 * (round a computed amount the way the charge is rounded first): a fraction of a cent or
 * a negative amount throws rather than showing a price no one will be charged.
 */
export function formatPrice(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError(`Not a price: ${cents}`);
  return priceFormat.format((cents + 0) / 100); // + 0 turns -0 into 0, never "-$0.00"
}
