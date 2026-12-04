import { afterEach, describe, expect, it, vi } from "vitest";
import { LEGAL_LINKS, LEGAL_PAGES_READY, SHARE_LINK_DAYS } from "@/lib/site";
import { isDraft, legalText, parseLegal, type LegalPage } from "@/lib/legal";

const page = (href: string) => href.slice(1) as LegalPage;

describe("legal texts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("has a text with a matching title for every legal link", () => {
    for (const { href, label } of LEGAL_LINKS) expect(legalText(page(href)).title).toBe(label);
  });

  // ROO-112: no draft or placeholder text may go live.
  it("can't be published while any text is still a draft", () => {
    for (const { href, label } of LEGAL_LINKS) {
      expect(LEGAL_PAGES_READY && isDraft(legalText(page(href))), label).toBe(false);
    }
  });

  it("drops editor's notes, a byte-order mark and CRLF line ends", () => {
    const text = parseLegal(
      "\uFEFF---\r\ntitle: Terms\r\nlastUpdated: 1 May 2027\r\n---\r\n<!-- note -->\r\nHi",
    );
    expect(text).toEqual({ title: "Terms", lastUpdated: "1 May 2027", body: "Hi" });
  });

  it("fills in the app's own values, and leaves the owner's for them", () => {
    const text = parseLegal(
      "---\ntitle: T\nlastUpdated: 1 May 2027\n---\nLinks last {{SHARE_LINK_DAYS}} days. {{COMPANY}}",
    );
    expect(text.body).toBe(`Links last ${SHARE_LINK_DAYS} days. {{COMPANY}}`);
    expect(isDraft(text)).toBe(true);
  });

  it("counts an unset support address as a draft, and a set one as filled in", async () => {
    const raw = "---\ntitle: T\nlastUpdated: 1 May 2027\n---\nEmail {{SUPPORT_EMAIL}}.";
    const withAddress = async (address: string) => {
      vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", address);
      vi.resetModules();
      const legal = await import("@/lib/legal");
      const text = legal.parseLegal(raw);
      return { body: text.body, draft: legal.isDraft(text) };
    };
    expect(await withAddress("")).toEqual({ body: "Email {{SUPPORT_EMAIL}}.", draft: true });
    expect(await withAddress("help@example.com")).toEqual({
      body: "Email help@example.com.",
      draft: false,
    });
  });

  it("knows a draft date, bracketed text and a Markdown link apart", () => {
    const at = (lastUpdated: string, body: string) => isDraft({ title: "T", lastUpdated, body });
    expect(at("DRAFT", "Done.")).toBe(true);
    expect(at("1 May 2027", "Last updated: [date]")).toBe(true);
    expect(at("1 May 2027", "See [the ICO](https://ico.org.uk).")).toBe(false);
  });
});
