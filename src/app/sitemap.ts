import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";
import { LEGAL_LINKS, LEGAL_PAGES_READY } from "@/lib/site";

/**
 * /sitemap.xml (ROO-118): the public pages only. The home page (today the analysis start;
 * the landing page once ROO-110 moves it to /) and the legal pages once they exist
 * (LEGAL_PAGES_READY). Nothing private: no admin, account or shared result pages (they
 * send noindex: NOINDEX in lib/seo.ts).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const paths = ["/", ...(LEGAL_PAGES_READY ? LEGAL_LINKS.map((l) => l.href) : [])];
  return paths.map((path) => ({
    url: new URL(path, base).href,
    changeFrequency: path === "/" ? "weekly" : "yearly",
    priority: path === "/" ? 1 : 0.3,
  }));
}
