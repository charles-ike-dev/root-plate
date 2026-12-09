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
  // A plain address (site.ts only takes letters, digits and . _ % + -), so it reads the same
  // as Markdown, in text and in a mailto: link.
  ["SUPPORT_EMAIL", SUPPORT_EMAIL],
  ["SHARE_LINK_DAYS", String(SHARE_LINK_DAYS)],
]);

/**
 * A link target the texts may use (components/legal/Markdown links nothing else): a web
 * or mail address, or a page of the site (a path, never "//host" or "/\\host", which
 * browsers open as another site).
 */
export const SAFE_HREF = /^(https:\/\/|mailto:|\/(?![/\\]))/i;

/** Reads one legal text, ready to show. A draft throws once the pages are live. */
export function legalText(page: LegalPage): LegalText {
  const file = path.join(process.cwd(), "src", "content", "legal", `${page}.md`);
  const text = parseLegal(readFileSync(file, "utf8"));
  const reasons = LEGAL_PAGES_READY ? draftReasons(text) : [];
  if (reasons.length) {
    // Every reason at once, so one rebuild fixes them all.
    if (process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() && !SUPPORT_EMAIL) {
      reasons.unshift("NEXT_PUBLIC_SUPPORT_EMAIL is set but isn't an email address");
    }
    throw new Error(`src/content/legal/${page}.md isn't ready: ${reasons.join("; ")}`);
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
      // A YAML value may be quoted: title: "Terms"
      return m ? [[m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")] as const] : [];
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
 * What a text still needs before it can go live: a real date, its {{values}} (including
 * an app value that isn't set), its [bracketed text] (not a link, footnote or
 * code), or the end of an editor's note. None means it's ready.
 */
export function draftReasons({ lastUpdated, body }: LegalText): string[] {
  const reasons: string[] = [];
  if (!isDate(lastUpdated)) {
    reasons.push(`lastUpdated "${lastUpdated}" isn't a date like "1 May 2027" or "2027-05-01"`);
  }
  const values = new Set(body.match(/\{\{[^}\n]*\}?\}?/g));
  if (values.size) reasons.push(`values to fill in: ${[...values].join(", ")}`);
  if (body.includes("<!--")) reasons.push("an editor's note has no closing -->");
  const brackets = new Set(withoutMarkdownBrackets(body).match(/\[[^\]]*\]/g));
  if (brackets.size) reasons.push(`placeholder text: ${[...brackets].join(", ")}`);
  // A link the page would show as words only (http:, #anchor, tel:, a relative address).
  const targets = [...body.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]);
  const unsafe = targets.filter((t) => !SAFE_HREF.test(t) && !/^mailto:\{\{/.test(t));
  if (unsafe.length) {
    reasons.push(`links the pages can't use (https:, mailto: or /a-page): ${unsafe.join(", ")}`);
  }
  return reasons;
}

export const isDraft = (text: LegalText) => draftReasons(text).length > 0;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "1 May 2027" or "2027-05-01", and a day that exists (not 31 February). */
function isDate(value: string) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const uk = value.match(/^(\d{1,2}) ([A-Z][a-z]+) (\d{4})$/);
  const [year, month, day] = iso
    ? [+iso[1], +iso[2], +iso[3]]
    : uk
      ? [+uk[3], MONTHS.indexOf(uk[2]) + 1, +uk[1]]
      : [0, 0, 0];
  const date = new Date(Date.UTC(year, month - 1, day));
  return month > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The text with Markdown's own uses of brackets taken out, leaving only placeholders. */
function withoutMarkdownBrackets(markdown: string) {
  const body = markdown
    .replace(/^ {0,3}(```|~~~)[\s\S]*?^ {0,3}\1/gm, "") // a fenced code block
    .replace(/`[^`\n]*`/g, "") // `inline code`
    .replace(/\\[[\]]/g, ""); // an escaped \[ or \]
  const label = (s: string) => s.trim().toLowerCase();
  // [ref]: https://… "optional title": the target is a web or mailto: address, a path or
  // an #anchor, unlike "[X]: some text", "[Company name]: TBC" or "[Office]: London:EC1".
  const definition =
    /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*(?:<[^>]*>|(?:https?:\/\/|mailto:)\S+|[/#.]\S*)(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gim;
  const defined = new Set([...body.matchAll(definition)].map((m) => label(m[1])));
  // No task-list checkboxes: the texts don't use them, and "- [X] days" is a placeholder.
  return (
    body
      .replace(definition, "")
      .replace(/\[\^[^\]]*\]/g, "") // a footnote[^1], and its [^1]: text
      .replace(/\[[^\]]*\]\([^)]*\)/g, "") // [a link](…)
      // [a link][ref], [ref][] and [ref], when ref is defined (else Markdown shows the brackets)
      .replace(/\[([^\]]*)\]\[([^\]]*)\]/g, (m, text: string, ref: string) =>
        defined.has(label(ref || text)) ? "" : m,
      )
      .replace(/\[([^\]]*)\]/g, (m, text: string) => (defined.has(label(text)) ? "" : m))
  );
}
