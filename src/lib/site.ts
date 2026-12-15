/** The site's title: the default tab title, and the start step's (see MealFlow). */
export const SITE_TITLE = "Rootplate · Good health starts from your plate";

/** Added to every page's own title (the root layout's title template uses it too). */
export const TITLE_SUFFIX = " · Rootplate";

/**
 * The header's "Sign in" link waits for the sign-in page (ROO-67 · 34), which turns this
 * on, so the header never links to a page that isn't there.
 */
export const SIGN_IN_READY = false;

/**
 * Google sign-in waits for the sign-in page (ROO-67 · 34), which turns this on; until
 * then it stays off even with GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set (lib/auth.ts).
 * ROO-67 must first decide what happens when an unconfirmed email-and-password account
 * already holds the Google user's address (someone may have signed up with it): Better
 * Auth won't link Google to an unconfirmed account, so the owner would be shut out, and
 * linking it anyway would let whoever set that password in. The usual answer: confirmed
 * by Google, the address is the owner's, so remove that password and its sessions, then
 * link.
 */
export const GOOGLE_SIGN_IN_READY = false;

/**
 * Emailing and sharing results wait for their tickets (ROO-60 · 44.1, ROO-62 · 45.1),
 * which turn this on, so the landing page never promises what the app can't do yet.
 */
export const RESULTS_SHARING_READY = false;

/** Plus's weekly summary waits for its own ticket, which turns this on. */
export const WEEKLY_SUMMARY_READY = false;

/** My meals (saved history, ROO-58 · 39) waits for its ticket, which turns this on. */
export const MEALS_HISTORY_READY = false;

/**
 * Links to Create account wait for the sign-up page (ROO-66 · 33), which turns this on,
 * apart from SIGN_IN_READY, so neither page is linked before it exists.
 */
export const SIGN_UP_READY = false;

/**
 * Buying (Plus, credit packs) waits for checkout (tickets 48 and 49) as well as sign-up,
 * so nothing offers a purchase that can't be paid for.
 */
export const CHECKOUT_READY = false;

/**
 * The legal pages (ROO-112 · 57) and every link to them wait for the owner's final texts
 * (src/content/legal: company details, dates; NEXT_PUBLIC_SUPPORT_EMAIL set in CI and
 * playwright.config.ts too). Turn this on then: until it is, the pages answer 404, and
 * once it is a draft fails the build.
 */
export const LEGAL_PAGES_READY = false;

/** Where the cookie notice remembers it was dismissed (localStorage, not a cookie). */
export const COOKIE_NOTICE_KEY = "rootplate-cookie-notice";

/**
 * Run in <head> before the first paint: marks <html data-cookie-notice="show"> unless
 * the notice was dismissed. The notice is in the server's HTML but hidden by CSS until
 * this mark, so on a first visit it is there from the first paint (nothing jumps down
 * later) and a returning visitor never sees it flash. Blocked storage means "show".
 */
export const COOKIE_NOTICE_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(
  COOKIE_NOTICE_KEY,
)})!=="ok")document.documentElement.dataset.cookieNotice="show"}catch(e){document.documentElement.dataset.cookieNotice="show"}`;

/** The privacy policy. The legal pages' text is in src/content/legal (ROO-112 renders it). */
export const PRIVACY_LINK = { href: "/privacy", label: "Privacy policy" } as const;

/** The legal pages, for the footer. */
export const LEGAL_LINKS = [
  PRIVACY_LINK,
  { href: "/terms", label: "Terms" },
  { href: "/refunds", label: "Refund policy" },
] as const;

/*
 * The design's placeholders, settled in ROO-113 (06) for the owner to confirm. The legal
 * texts get these filled in by lib/legal.ts, so they can't drift from the code.
 */

/**
 * The support address for "Contact us" and payment problems. A placeholder until the
 * owner sets NEXT_PUBLIC_SUPPORT_EMAIL; nothing shows it before the legal pages ship.
 */
export const SUPPORT_EMAIL = supportEmail(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);

/** The address, trimmed, if it looks like one; otherwise "" (not set). */
function supportEmail(value: string | undefined) {
  const address = value?.trim() ?? "";
  // Strict: it is shown in the legal texts' Markdown and in mailto: links as it is.
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(address)
    ? address
    : "";
}

/** The landing footer's last line (the design's): year and holder for the owner to confirm with the company details (ROO-113), and to update each year. */
export const COPYRIGHT_LINE = "© 2026 Rootplate. Made in the UK.";

/** Shared result links stop working after this many days (ROO-62 · 45.1). */
export const SHARE_LINK_DAYS = 30;
