import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEGAL_LINKS, SHARE_LINK_DAYS } from "@/lib/site";
import { isDraft, parseLegal, type LegalPage } from "@/lib/legal";

const page = (href: string) => href.slice(1) as LegalPage;
/** A text as written, read whatever LEGAL_PAGES_READY says. */
const source = (name: LegalPage) =>
  parseLegal(readFileSync(`src/content/legal/${name}.md`, "utf8"));

describe("legal texts", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/site");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("has a text with a matching title for every legal link", () => {
    for (const { href, label } of LEGAL_LINKS) expect(source(page(href)).title).toBe(label);
  });

  // ROO-112: no draft or placeholder text may go live. legalText refuses one once the
  // pages are on, which fails the static build.
  it("refuses a draft once the legal pages are live", async () => {
    vi.doMock("@/lib/site", async (real) => ({
      ...(await real<typeof import("@/lib/site")>()),
      LEGAL_PAGES_READY: true,
    }));
    vi.resetModules();
    const legal = await import("@/lib/legal");
    for (const { href } of LEGAL_LINKS) {
      const draft = isDraft(source(page(href)));
      if (draft) expect(() => legal.legalText(page(href))).toThrow(/isn't ready/);
      else expect(legal.legalText(page(href)).body).not.toBe("");
    }
  });

  it("names a mistyped address, and everything else left, in one error", async () => {
    vi.doMock("@/lib/site", async (real) => ({
      ...(await real<typeof import("@/lib/site")>()),
      LEGAL_PAGES_READY: true,
    }));
    // A made-up draft in a folder of its own, so finishing the real texts changes nothing.
    const dir = mkdtempSync(path.join(tmpdir(), "rootplate-legal-"));
    mkdirSync(path.join(dir, "src", "content", "legal"), { recursive: true });
    writeFileSync(
      path.join(dir, "src", "content", "legal", "privacy.md"),
      "---\ntitle: Privacy policy\nlastUpdated: DRAFT\n---\n{{COMPANY}}, {{SUPPORT_EMAIL}}",
    );
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", "support@rootplate");
    vi.resetModules();
    const legal = await import("@/lib/legal");
    try {
      expect(() => legal.legalText("privacy")).toThrow(
        /isn't an email address; lastUpdated "DRAFT" isn't a date.*\{\{COMPANY\}\}/,
      );
    } finally {
      vi.restoreAllMocks();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("drops editor's notes, a byte-order mark and CRLF line ends", () => {
    const text = parseLegal(
      "\uFEFF---\r\ntitle: Terms\r\nlastUpdated: 1 May 2027\r\n---\r\n<!-- note -->\r\nHi",
    );
    expect(text).toEqual({ title: "Terms", lastUpdated: "1 May 2027", body: "Hi" });
  });

  it("reads front matter in any order and spacing", () => {
    const text = parseLegal("---\nlastUpdated:1 May 2027 \n  title :  Terms\n---\nHi");
    expect(text).toEqual({ title: "Terms", lastUpdated: "1 May 2027", body: "Hi" });
    expect(() => parseLegal("---\ntitle: Terms\n---\nHi")).toThrow(/front matter/);
    const quoted = parseLegal("---\ntitle: \"Terms\"\nlastUpdated: '1 May 2027'\n---\nHi");
    expect(quoted).toEqual({ title: "Terms", lastUpdated: "1 May 2027", body: "Hi" });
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
    expect(await withAddress("  ")).toEqual({ body: "Email {{SUPPORT_EMAIL}}.", draft: true });
    expect(await withAddress("not an address")).toMatchObject({ draft: true });
    expect(await withAddress(" help@example.com ")).toEqual({
      body: "Email help@example.com.",
      draft: false,
    });
  });

  it("knows a draft date, bracketed text and a Markdown link apart", () => {
    const at = (lastUpdated: string, body: string) => isDraft({ title: "T", lastUpdated, body });
    expect(at("DRAFT", "Done.")).toBe(true);
    expect(at("Draft", "Done.")).toBe(true);
    expect(at("1 May 2027", "Last updated: [date]")).toBe(true);
    expect(at("1 May 2027", "A note <!-- left open")).toBe(true);
    const inherited = parseLegal("---\ntitle: T\nlastUpdated: 1 May 2027\n---\n{{toString}}");
    expect(inherited.body).toBe("{{toString}}");
    expect(isDraft(inherited)).toBe(true);
    for (const done of [
      "See [the ICO](https://ico.org.uk).",
      "See [the ICO][ico].\n\n[ico]: https://ico.org.uk",
      "See [ICO].\n\n[ICO]: https://ico.org.uk",
      "A footnote[^1].\n\n[^1]: Its text.",
      "Email [us].\n\n[us]: mailto:help@example.com",
    ]) {
      expect(at("1 May 2027", done), done).toBe(false);
    }
    for (const notYet of ["TBC", "TBC 2027", "Draft 1", "31 February 2027", "2027-13-01"]) {
      expect(at(notYet, "Done."), notYet).toBe(true);
    }
    expect(at("2027-05-01", "Done.")).toBe(false);
    expect(at("1 May 2027", "The `analysis[0]` field, and an escaped \\[1\\].")).toBe(false);
    expect(at("1 May 2027", "```\nlist[0]\n```")).toBe(false);
    for (const left of [
      "Refunds within [X] days.",
      "[Company name]: registered in England",
      "Registered as [Company name][Company number].",
      "[Company name]: TBC",
      "[Registered office]: London:EC1",
      "- [X] days to ask for a refund.",
    ]) {
      expect(at("1 May 2027", left), left).toBe(true);
    }
  });
});
