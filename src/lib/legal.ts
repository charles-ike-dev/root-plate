import { readFileSync } from "fs";
import path from "path";
import { LEGAL_PAGES_READY, SHARE_LINK_DAYS, SUPPORT_EMAIL } from "@/lib/site";

/**
 * The legal texts (privacy policy, terms, refund policy), kept as Markdown in
 * src/content/legal so the owner can edit them without touching code (ROO-113, ROO-112).
 * Each starts with front matter (title, lastUpdated) and may hold <!-- editor's notes -->,
 * which are never shown.
 *
 * The pages must be rendered at build time (static), so the files are read then, and a
 * draft makes the build fail once LEGAL_PAGES_READY is on, with the build's own
 * NEXT_PUBLIC_SUPPORT_EMAIL.
 */
export type LegalPage = "privacy" | "terms" | "refunds";

export type LegalText = { title: string; lastUpdated: string; body: string };

/** Values the app fills in, so the texts always match the code. */
const FILLED = new Map([
  ["SUPPORT_EMAIL", SUPPORT_EMAIL],
  ["SHARE_LINK_DAYS", String(SHARE_LINK_DAYS)],
]);

/** Reads one legal text, ready to show. A draft throws once the pages are live. */
export function legalText(page: LegalPage): LegalText {
  const file = path.join(process.cwd(), "src", "content", "legal", `${page}.md`);
  const text = parseLegal(readFileSync(file, "utf8"));
  if (LEGAL_PAGES_READY && isDraft(text)) {
    const rejected = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() && !SUPPORT_EMAIL;
    throw new Error(
      rejected
        ? "NEXT_PUBLIC_SUPPORT_EMAIL is set but isn't an email address"
        : `src/content/legal/${page}.md still has values to fill in`,
    );
  }
  return text;
}

/** Front matter parsed, editor's notes removed, the app's values filled in. */
export function parseLegal(raw: string): LegalText {
  // Editors on Windows may add a byte-order mark or CRLF line ends.
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const head = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  const fields = new Map(
    (head?.[1] ?? "").split("\n").flatMap((line) => {
      const m = line.match(/^\s*(\w+)\s*:\s*(.*?)\s*$/);
      return m ? [[m[1], m[2]] as const] : [];
    }),
  );
  const title = fields.get("title");
  const lastUpdated = fields.get("lastUpdated");
  if (!head || !title || !lastUpdated) {
    throw new Error("A legal text must start with front matter: title and lastUpdated");
  }
  const body = text
    .slice(head[0].length)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{(\w+)\}\}/g, (token, name: string) => FILLED.get(name) || token)
    .trim();
  return { title, lastUpdated, body };
}

/**
 * Whether a text still has something to fill in: a date that isn't one, a {{value}} (an
 * app value that isn't set), [bracketed text] (not a link, footnote or checkbox), or an
 * editor's note left unclosed.
 */
export function isDraft({ lastUpdated, body }: LegalText): boolean {
  return (
    Number.isNaN(Date.parse(lastUpdated)) || // DRAFT, TBC…: not a date yet
    body.includes("{{") ||
    body.includes("<!--") ||
    /\[[^\]]*\]/.test(withoutMarkdownBrackets(body))
  );
}

/** The text with Markdown's own uses of brackets taken out, leaving only placeholders. */
function withoutMarkdownBrackets(body: string) {
  const label = (s: string) => s.trim().toLowerCase();
  // [ref]: https://… "optional title" (a destination has no spaces, unlike "[X]: some text")
  const definition =
    /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*(?:<[^>]*>|\S+)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gm;
  const defined = new Set([...body.matchAll(definition)].map((m) => label(m[1])));
  return (
    body
      .replace(definition, "")
      .replace(/^(\s*(?:[-*+]|\d+\.)\s+)\[[ xX]\]/gm, "$1") // - [ ] a task list item
      .replace(/\[\^[^\]]*\]/g, "") // a footnote[^1], and its [^1]: text
      .replace(/\[[^\]]*\]\([^)]*\)/g, "") // [a link](…)
      // [a link][ref], [ref][] and [ref], when ref is defined (else Markdown shows the brackets)
      .replace(/\[([^\]]*)\]\[([^\]]*)\]/g, (m, text: string, ref: string) =>
        defined.has(label(ref || text)) ? "" : m,
      )
      .replace(/\[([^\]]*)\]/g, (m, text: string) => (defined.has(label(text)) ? "" : m))
  );
}
