import type { MetadataRoute } from "next";
import { DISALLOWED_PATHS, siteUrl } from "@/lib/seo";

/**
 * /robots.txt (ROO-118): crawl the site but the API, and find the sitemap. Private pages
 * keep themselves out of results with noindex (NOINDEX in lib/seo.ts), which crawlers
 * can only read on a page they may fetch, so they aren't blocked here.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS },
    sitemap: new URL("/sitemap.xml", siteUrl()).href,
  };
}
