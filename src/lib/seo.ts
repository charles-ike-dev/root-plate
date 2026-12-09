import type { Metadata } from "next";

/**
 * Search and sharing (ROO-118 · 56.5).
 *
 * The site's own address, for every absolute URL (metadataBase, the sitemap, robots.txt):
 * NEXT_PUBLIC_SITE_URL (the production domain, decided in ROO-122; read when building),
 * else Vercel's production address, else this machine. Only an http(s) origin is taken.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  for (const candidate of [
    env.NEXT_PUBLIC_SITE_URL?.trim(),
    env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`,
  ]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return new URL(url.origin);
    } catch {
      // Not an address: try the next one.
    }
  }
  return new URL("http://localhost:3000");
}

/**
 * For every page that mustn't appear in search results: the admin pages, and once they
 * exist account, billing, My meals and shared results (`/s/[token]`). Set it in the
 * page's or layout's metadata: `export const metadata = { robots: NOINDEX }`.
 *
 * This, not robots.txt, is what keeps them out: a crawler must be able to fetch a page to
 * read its noindex (one blocked by robots.txt can still be listed from a link elsewhere),
 * and link previews (X's, Facebook's) obey robots.txt too, so a blocked shared result
 * would show no preview.
 */
export const NOINDEX: Metadata["robots"] = { index: false, follow: false };

/** What robots.txt keeps crawlers out of: what isn't pages at all (the API). */
export const DISALLOWED_PATHS = ["/api/"];
