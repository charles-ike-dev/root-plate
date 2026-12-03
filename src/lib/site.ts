/** The site's title: the default tab title, and the start step's (see MealFlow). */
export const SITE_TITLE = "Rootplate · Good health starts on your plate";

/** Added to every page's own title (the root layout's title template uses it too). */
export const TITLE_SUFFIX = " · Rootplate";

/**
 * The header's "Sign in" link waits for the sign-in page (ROO-67 · 34), which turns this
 * on, so the header never links to a page that isn't there.
 */
export const SIGN_IN_READY = false;

/**
 * The footer's links to the legal pages wait for the pages themselves (ROO-112 · 57),
 * which turns this on, so the footer never links to a page that isn't there.
 */
export const LEGAL_PAGES_READY = false;

/** Where the cookie notice remembers it was dismissed (localStorage, not a cookie). */
export const COOKIE_NOTICE_KEY = "rootplate-cookie-notice";

/** The privacy policy (path to confirm when ROO-112 builds it). */
export const PRIVACY_LINK = { href: "/privacy", label: "Privacy policy" } as const;

/** The legal pages, for the footer (paths to confirm when ROO-112 builds them). */
export const LEGAL_LINKS = [
  PRIVACY_LINK,
  { href: "/terms", label: "Terms" },
  { href: "/refund-policy", label: "Refund policy" },
] as const;
