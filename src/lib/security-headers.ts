/**
 * Security headers for every response (ROO-134 · 17.3), set in next.config.ts.
 *
 * The Content Security Policy is static, not nonce-based: a nonce needs every page
 * rendered per request, which turns off the static shells that cacheComponents gives
 * (the Next.js CSP guide: nonces don't work with partial prerendering). So inline
 * scripts are allowed ('unsafe-inline': Next inlines the page data and its bootstrap),
 * while scripts from other sites, plugins, <base> changes, framing and form posts
 * elsewhere are not.
 *
 * Today the app only talks to itself. When sign-in (Google) or payments arrive, add
 * their origins to the lists in `THIRD_PARTY` below, and check the flows with the
 * browser console open.
 */

/*
 * Known limit: the policy has no report-to, so a violation in production shows only in
 * that visitor's console. Add a reporting endpoint with the monitoring service, when the
 * app gets one.
 */

/** Other sites the app uses, per directive. Empty until sign-in and payments exist. */
const THIRD_PARTY = {
  script: [] as string[],
  connect: [] as string[],
  frame: [] as string[],
  // Saved meals' photos: signed links to Supabase Storage (ROO-24, lib/photo-storage.ts).
  img: [photoOrigin()],
  formAction: [] as string[],
};

/**
 * Where saved meals' photos load from: SUPABASE_URL's origin when the app is built with
 * it (the policy is fixed at build time), else any Supabase project. Images only, and
 * each link is signed and expires.
 */
function photoOrigin(): string {
  try {
    const u = new URL(process.env.SUPABASE_URL?.trim() ?? "");
    if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
  } catch {}
  return "https://*.supabase.co";
}

const list = (...sources: string[]) => sources.filter(Boolean).join(" ");

/**
 * `dev`: served by `next dev` (next.config.ts decides it from the Next phase, which,
 * unlike NODE_ENV, a shell can't get wrong).
 */
export function contentSecurityPolicy(dev: boolean): string {
  return [
    `default-src 'self'`,
    // React needs eval in development only (for its debugging stacks).
    `script-src ${list("'self'", "'unsafe-inline'", dev ? "'unsafe-eval'" : "", ...THIRD_PARTY.script)}`,
    // Inline style attributes (score rings, bars) and the styles Next inlines.
    `style-src 'self' 'unsafe-inline'`,
    // blob: for the meal photo preview, data: for small inline images.
    `img-src ${list("'self'", "blob:", "data:", ...THIRD_PARTY.img)}`,
    `font-src 'self'`,
    // 'self' covers the API and, in development, the reload socket.
    `connect-src ${list("'self'", ...THIRD_PARTY.connect)}`,
    `frame-src ${THIRD_PARTY.frame.length ? list(...THIRD_PARTY.frame) : "'none'"}`,
    `worker-src 'self' blob:`,
    `manifest-src 'self'`,
    `media-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action ${list("'self'", ...THIRD_PARTY.formAction)}`,
    // No other site may show the app in a frame (clickjacking).
    `frame-ancestors 'none'`,
    // No upgrade-insecure-requests: a production build served over plain HTTP (a phone
    // on the local network, an HTTP staging host) would then ask for its own files over
    // HTTPS and load nothing. HSTS already keeps the real site on HTTPS.
  ].join("; ");
}

/** Headers for every response. */
export function securityHeaders(dev: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(dev) },
    // HTTPS only, for two years. Not in development (an HTTPS dev server would pin
    // localhost to HTTPS), and not for subdomains: that is the domain owner's call.
    ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000" }]),
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Other sites see only the origin, never the page (a step, an admin page).
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // For browsers without frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    // The camera on the app's own pages only (meal photos); nothing else is needed.
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(), geolocation=()",
    },
  ];
}

/** API answers hold a person's data (their meal, their analysis): never stored. */
export const API_HEADERS = [{ key: "Cache-Control", value: "no-store" }];
