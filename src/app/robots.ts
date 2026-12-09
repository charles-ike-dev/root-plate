import type { MetadataRoute } from "next";
import { PRIVATE_PATHS, siteUrl } from "@/lib/seo";

/**
 * /robots.txt (ROO-118): crawl the public site, leave the private paths alone, and find
 * the sitemap. Private pages also send noindex themselves (NOINDEX in lib/seo.ts), which
 * is what keeps them out of results if a link to one is found elsewhere.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    sitemap: new URL("/sitemap.xml", siteUrl()).href,
  };
}
