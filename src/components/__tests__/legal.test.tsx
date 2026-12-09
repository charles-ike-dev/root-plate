import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { legalPagesShown } from "@/components/legal/LegalPage";
import { Markdown } from "@/components/legal/Markdown";
import { legalText, type LegalPage } from "@/lib/legal";
import { LEGAL_PAGES_READY } from "@/lib/site";

/* The legal pages (ROO-112): their Markdown, drawn without HTML from the texts. */

const html = (source: string) => renderToStaticMarkup(<Markdown source={source} />);

describe("the legal texts' Markdown", () => {
  it("draws sections, paragraphs, lists and bold", () => {
    const out = html(
      "Intro line\nsame paragraph.\n\n## What we collect\n\n- **Your account.** An email\n- Photos\n\n1. One\n2. Two",
    );
    expect(out).toContain('<p class="text-body text-muted">Intro line same paragraph.</p>');
    expect(out).toContain('<h2 class="text-h3 text-ink">What we collect</h2>');
    expect(out).toMatch(
      /<ul class="[^"]*list-disc[^"]*"><li><strong[^>]*>Your account\.<\/strong> An email<\/li><li>Photos<\/li><\/ul>/,
    );
    expect(out).toMatch(/<ol class="[^"]*list-decimal[^"]*"><li>One<\/li><li>Two<\/li><\/ol>/);
  });

  it("links only to web, mail and site addresses, and never lets HTML through", () => {
    const out = html(
      "[Mail us](mailto:help@x.example), [our terms](/terms), [site](https://x.example), [bad](javascript:alert(1)), [far](//evil.example) <img src=x onerror=alert(1)>",
    );
    expect(out).toContain('href="mailto:help@x.example"');
    expect(out).toContain('href="/terms"');
    expect(out).toContain('href="https://x.example"');
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain('href="//evil.example"');
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
  });

  it("draws every real text, one section per ## heading", () => {
    for (const page of ["privacy", "terms", "refunds"] as LegalPage[]) {
      const { body } = legalText(page);
      const headings = body.match(/^##\s/gm)?.length ?? 0;
      const out = html(body);
      expect(out.match(/<h2 /g)?.length, page).toBe(headings);
      expect(headings, page).toBeGreaterThan(3);
    }
  });
});

describe("the legal pages", () => {
  it("stay hidden (404) until the real texts are in, but in the browser tests' build", () => {
    expect(legalPagesShown()).toBe(LEGAL_PAGES_READY || process.env.E2E_DEV_PAGES === "1");
  });
});
