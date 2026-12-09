import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { legalPagesShown } from "@/components/legal/LegalPage";
import { Markdown } from "@/components/legal/Markdown";
import { legalText, type LegalPage } from "@/lib/legal";
import { LEGAL_PAGES_READY } from "@/lib/site";

/* The legal pages (ROO-112): their Markdown, drawn without HTML from the texts. */

afterEach(() => {
  vi.unstubAllEnvs();
});

const html = (source: string) => renderToStaticMarkup(<Markdown source={source} />);
const lines = (...l: string[]) => l.join("\n");

describe("the legal texts' Markdown", () => {
  it("draws sections, paragraphs, lists and bold", () => {
    const out = html(
      lines(
        "Intro line",
        "same paragraph.",
        "",
        "## What we collect",
        "",
        "- **Your account.** An email",
        "- Photos",
        "",
        "1. One",
        "2. Two",
      ),
    );
    expect(out).toContain('<p class="text-body text-muted">Intro line same paragraph.</p>');
    expect(out).toContain('<h2 class="text-h3 text-ink">What we collect</h2>');
    expect(out).toMatch(
      /<ul class="[^"]*list-disc[^"]*"><li><strong[^>]*>Your account\.<\/strong> An email<\/li><li>Photos<\/li><\/ul>/,
    );
    expect(out).toMatch(/<ol class="[^"]*list-decimal[^"]*"><li>One<\/li><li>Two<\/li><\/ol>/);
  });

  it("keeps what follows a ### heading, wrapped list items and loose lists", () => {
    const out = html(
      lines(
        "### Cookies",
        "We use one essential cookie.",
        "",
        "- first item",
        "  wraps here",
        "",
        "- second item",
      ),
    );
    expect(out).toContain(">Cookies</h3>");
    expect(out).toContain(">We use one essential cookie.</p>");
    expect(out).toMatch(/<ul [^>]*><li>first item wraps here<\/li><li>second item<\/li><\/ul>/);
  });

  it("finds a heading or list right after a paragraph, with no blank line", () => {
    const out = html(
      lines("Please don’t:", "- upload photos", "- break things", "## Contact us", "Email us."),
    );
    expect(out).toContain(">Please don’t:</p>");
    expect(out).toMatch(/<li>upload photos<\/li><li>break things<\/li>/);
    expect(out).toContain(">Contact us</h2>");
    expect(out).toContain(">Email us.</p>");
  });

  it("keeps a numbered list's first number, and an indented line after a blank in its item", () => {
    const out = html(lines("3. Cancel", "", "   in Account settings.", "", "4. Wait"));
    expect(out).toMatch(
      /<ol start="3"[^>]*><li>Cancel in Account settings\.<\/li><li>Wait<\/li><\/ol>/,
    );
  });

  it("keeps a wrapped line that starts with a year in its bullet", () => {
    const out = html(lines("- Prices change from 1 May", "2027. After that, renewals cost more."));
    expect(out).toMatch(
      /<li>Prices change from 1 May 2027\. After that, renewals cost more\.<\/li>/,
    );
    expect(out).not.toContain("<ol");
  });

  it("keeps a wrapped line that starts with a number or dash word in its paragraph", () => {
    const out = html(lines("The policy changed in", "2026. From then on we keep less."));
    expect(out).toContain(">The policy changed in 2026. From then on we keep less.</p>");
    expect(out).not.toContain("<ol");
  });

  it("draws italics and escapes, and bold in a link's words", () => {
    const out = html("we *never* sell \\*stars\\* [**our terms**](/terms)");
    expect(out).toContain("<em>never</em>");
    expect(out).toContain(" *stars* ");
    expect(out).toMatch(/<a [^>]*href="\/terms"[^>]*><strong[^>]*>our terms<\/strong><\/a>/);
  });

  it("links inside bold, with a title, and in any letter case", () => {
    const out = html(
      '**Read our [Refund policy](/refunds).** [Site](HTTPS://x.example "Rootplate") [Mail](Mailto:a@x.example)',
    );
    expect(out).toMatch(
      /<strong[^>]*>Read our <a [^>]*href="\/refunds"[^>]*>Refund policy<\/a>\.<\/strong>/,
    );
    expect(out).toContain('href="HTTPS://x.example"');
    expect(out).toContain('href="Mailto:a@x.example"');
  });

  it("links only to web, mail and site addresses, and never lets HTML through", () => {
    const out = html(
      "[Mail us](mailto:help@x.example), [our terms](/terms), [site](https://x.example), [bad](javascript:alert(1)), [far](//evil.example) [back](/\\evil.example) <img src=x onerror=alert(1)>",
    );
    expect(out).toContain('href="mailto:help@x.example"');
    expect(out).toContain('href="/terms"');
    expect(out).toContain('href="https://x.example"');
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain('href="//evil.example"');
    expect(out).not.toContain('href="/\\evil.example"');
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
    vi.stubEnv("E2E_DEV_PAGES", "");
    expect(legalPagesShown()).toBe(LEGAL_PAGES_READY);
    vi.stubEnv("E2E_DEV_PAGES", "1");
    expect(legalPagesShown()).toBe(true);
  });
});
