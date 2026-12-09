import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { metadata as adminMetadata } from "@/app/admin/corrections/layout";
import { metadata as welcomeMetadata } from "@/app/welcome/page";
import { DISALLOWED_PATHS, NOINDEX, siteUrl } from "@/lib/seo";
import { LEGAL_PAGES_READY } from "@/lib/site";

/* Search and sharing (ROO-118). */

describe("the site's address", () => {
  it("comes from NEXT_PUBLIC_SITE_URL, then Vercel's production address, then this machine", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://rootplate.example/some/path" }).href).toBe(
      "https://rootplate.example/",
    );
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "rootplate.vercel.app" }).href).toBe(
      "https://rootplate.vercel.app/",
    );
    expect(siteUrl({}).href).toBe("http://localhost:3000/");
  });

  it("keeps a Vercel preview's links on the preview", () => {
    const env = {
      VERCEL_ENV: "preview",
      VERCEL_URL: "rootplate-git-x.vercel.app",
      NEXT_PUBLIC_SITE_URL: "https://rootplate.example",
    };
    expect(siteUrl(env).href).toBe("https://rootplate-git-x.vercel.app/");
    expect(siteUrl({ ...env, VERCEL_ENV: "production" }).href).toBe("https://rootplate.example/");
  });

  it("ignores anything that isn't an http(s) address", () => {
    for (const bad of ["rootplate.example", "javascript:alert(1)", "ftp://x.example", " "]) {
      expect(siteUrl({ NEXT_PUBLIC_SITE_URL: bad }).href).toBe("http://localhost:3000/");
    }
  });
});

describe("sitemap.xml", () => {
  it("lists the home page, and the legal pages once they exist, nothing private", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    expect(urls[0]).toBe("/");
    expect(urls.length).toBe(LEGAL_PAGES_READY ? 4 : 1);
    for (const path of urls) {
      for (const p of ["/admin", "/api", "/account", "/billing", "/meals", "/s/", "/welcome"]) {
        expect(path.startsWith(p)).toBe(false);
      }
    }
  });
});

describe("robots.txt", () => {
  it("keeps crawlers out of the API only, so they can read private pages' noindex", () => {
    const { rules, sitemap: map } = robots();
    expect(rules).toMatchObject({ userAgent: "*", allow: "/", disallow: ["/api/"] });
    expect(DISALLOWED_PATHS).toEqual(["/api/"]);
    expect(map).toBe(new URL("/sitemap.xml", siteUrl()).href);
  });
});

describe("private pages", () => {
  it("send noindex: the admin page, and the landing page until it moves to /", () => {
    expect(NOINDEX).toEqual({ index: false, follow: false });
    expect(adminMetadata.robots).toBe(NOINDEX);
    // The landing page's links are still followed.
    expect(welcomeMetadata.robots).toEqual({ index: false, follow: true });
  });
});
