import { readFileSync } from "fs";
import path from "path";
import { SHARE_LINK_DAYS, SUPPORT_EMAIL } from "@/lib/site";

/**
 * The legal texts (privacy policy, terms, refund policy), kept as Markdown in
 * src/content/legal so the owner can edit them without touching code (ROO-113, ROO-112).
 * Each starts with front matter (title, lastUpdated) and may hold <!-- editor's notes -->,
 * which are never shown.
 */
export type LegalPage = "privacy" | "terms" | "refunds";

export type LegalText = { title: string; lastUpdated: string; body: string };

/** Values the app fills in, so the texts always match the code. */
const FILLED: Record<string, string> = {
  SUPPORT_EMAIL,
  SHARE_LINK_DAYS: String(SHARE_LINK_DAYS),
};

/** Reads one legal text: front matter parsed, notes removed, known values filled in. */
export function legalText(page: LegalPage): LegalText {
  const file = path.join(process.cwd(), "src", "content", "legal", `${page}.md`);
  return parseLegal(readFileSync(file, "utf8"));
}

export function parseLegal(raw: string): LegalText {
  // Editors on Windows may add a byte-order mark or CRLF line ends.
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const head = text.match(/^---\ntitle: (.+)\nlastUpdated: (.+)\n---\n/);
  if (!head) throw new Error("A legal text must start with front matter: title, lastUpdated");
  const body = text
    .slice(head[0].length)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{(\w+)\}\}/g, (token, name: string) => FILLED[name] || token)
    .trim();
  return { title: head[1].trim(), lastUpdated: head[2].trim(), body };
}

/**
 * Whether a text still has anything left to fill in: a DRAFT date, a {{value}} (including
 * an app value that isn't set) or [bracketed text] that isn't a Markdown link.
 */
export function isDraft({ lastUpdated, body }: LegalText): boolean {
  return lastUpdated === "DRAFT" || /\{\{|\[[^\]]*\](?!\()/.test(body);
}
