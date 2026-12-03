/**
 * Plans, prices, credits and their rules: the one place these numbers live (ROO-86 · 01).
 * The billing pages, checkout and the credit ledger read them from here, so a price
 * change is a change to this file only.
 *
 * Today's values are the design's placeholders, used in test mode until the owner
 * confirms them (see the comment on ROO-86). Prices are in US dollars, in cents.
 */

export const CURRENCY = "usd";

/**
 * Who takes the payments: Stripe for cards and PayPal (subscriptions and packs), and
 * Coinbase Commerce for crypto, which has no recurring payments, so a crypto plan is
 * paid one month at a time with a reminder. Their keys come from the environment
 * (.env.example), never from here.
 */
export const PROVIDERS = {
  card: "stripe",
  paypal: "stripe",
  crypto: "coinbase-commerce",
} as const;

/** The cryptocurrencies a crypto payment can use. */
export const CRYPTO_CURRENCIES = ["BTC", "ETH", "USDC"] as const;

export type PlanId = "free" | "plus";

export type Plan = {
  id: PlanId;
  name: string;
  /** Credits given each month. */
  monthlyCredits: number;
  /** Price per month and per year, in cents; null for the free plan. */
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  /** How many saved meals My meals keeps; null for no limit. */
  historyLimit: number | null;
};

export const PLANS: Record<PlanId, Plan> = {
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
};

export type CreditPack = { id: string; credits: number; price: number };

/** One-off credit packs, in cents. */
export const CREDIT_PACKS: CreditPack[] = [
  { id: "pack-20", credits: 20, price: 299 },
  { id: "pack-50", credits: 50, price: 599 },
  { id: "pack-120", credits: 120, price: 1199 },
];

export const CREDIT_RULES = {
  /** Credits one analysis costs. */
  perAnalysis: 1,
  /** Correcting a food name and re-analysing the same meal cost nothing. */
  correctionsFree: true,
  reanalysisFree: true,
  /** Unused monthly plan credits carry over this many months, then lapse. */
  planCreditRolloverMonths: 1,
  /** Pack credits never expire. */
  packCreditsExpire: false,
  /** A guest (no account) gets one free analysis per device (ticket 38). */
  guestFreeAnalyses: 1,
} as const;

/** A price in cents as people read it: 499 → "$4.99". */
export function formatPrice(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: CURRENCY }).format(
    cents / 100,
  );
}
