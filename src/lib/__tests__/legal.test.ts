import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { LEGAL_LINKS, LEGAL_PAGES_READY } from "@/lib/site";

const legal = (page: string) =>
  readFileSync(path.join(__dirname, "..", "..", "content", "legal", `${page}.md`), "utf8");

// Every legal link has its text, and no draft or {{placeholder}} can go live (ROO-113).
describe("legal texts", () => {
  const pages = LEGAL_LINKS.map((link) => ({ ...link, text: legal(link.href.slice(1)) }));

  it("has a text with a title for every legal link", () => {
    for (const { label, text } of pages) {
      expect(text, label).toMatch(new RegExp(`^---\\r?\\ntitle: ${label}\\r?\\nlastUpdated: `));
    }
  });

  it("can't be published while any text is still a draft", () => {
    for (const { label, text } of pages) {
      // Outside the editor's notes: a DRAFT date, a {{value}} or [bracketed text] that
      // isn't a Markdown link.
      const shown = text.replace(/<!--[\s\S]*?-->/g, "");
      const draft = /lastUpdated: DRAFT|\{\{|\[[^\]]*\](?!\()/.test(shown);
      expect(LEGAL_PAGES_READY && draft, `${label} is still a draft`).toBe(false);
    }
  });
});
