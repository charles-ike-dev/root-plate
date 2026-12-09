import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The Markdown the legal texts use (src/content/legal), drawn as React elements, so no
 * text can inject HTML (ROO-112 · 57): "## " and "### " headings, "- " (or "* ") and
 * "1. " lists (an item may wrap onto more lines; a blank line between items keeps one
 * list), paragraphs (lines joined), **bold** and [links](https://…, mailto:…, /a-page).
 * A heading or list may follow a paragraph without a blank line. Anything else stays
 * plain text. Each "## " heading starts a section, as in the Figma template.
 */

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h3"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

type Section = { heading?: string; blocks: Block[] };

const H2 = /^##\s+(.+)$/;
const H3 = /^###\s+(.+)$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^\d+[.)]\s+(.*)$/;

/** The text as sections of blocks, line by line. */
export function parseMarkdown(source: string): Section[] {
  const sections: Section[] = [{ blocks: [] }];
  const blocks = () => sections[sections.length - 1].blocks;
  let open: Block | null = null; // the paragraph or list lines are added to
  let blank = false; // a blank line since the last text line

  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) {
      blank = true;
      if (open?.kind === "p") open = null; // a paragraph ends; a list may go on
      continue;
    }
    const h2 = line.match(H2);
    const h3 = line.match(H3);
    const item = line.match(BULLET) ?? line.match(NUMBERED);
    const kind = line.match(BULLET) ? "ul" : "ol";
    if (h2) {
      sections.push({ heading: h2[1], blocks: [] });
      open = null;
    } else if (h3) {
      blocks().push({ kind: "h3", text: h3[1] });
      open = null;
    } else if (item) {
      if (open && open.kind === kind) open.items.push(item[1]);
      else {
        open = { kind, items: [item[1]] };
        blocks().push(open);
      }
    } else if (open && open.kind !== "p" && !blank) {
      // A wrapped list item: the rest of the item before.
      open.items[open.items.length - 1] += ` ${line}`;
    } else if (open?.kind === "p") {
      open.lines.push(line);
    } else {
      open = { kind: "p", lines: [line] };
      blocks().push(open);
    }
    blank = false;
  }
  return sections.filter((s) => s.heading !== undefined || s.blocks.length);
}

export function Markdown({ source }: { source: string }) {
  return (
    <>
      {parseMarkdown(source).map(({ heading, blocks }, i) => (
        <section key={i} className="flex flex-col gap-1.5">
          {heading !== undefined && <h2 className="text-h3 text-ink">{inline(heading)}</h2>}
          {blocks.map((block, j) => renderBlock(block, j))}
        </section>
      ))}
    </>
  );
}

function renderBlock(block: Block, key: number): ReactNode {
  if (block.kind === "h3") {
    return (
      <h3 key={key} className="mt-2 text-label text-ink">
        {inline(block.text)}
      </h3>
    );
  }
  if (block.kind === "p") {
    return (
      <p key={key} className="text-body text-muted">
        {inline(block.lines.join(" "))}
      </p>
    );
  }
  const List = block.kind;
  return (
    <List
      key={key}
      className={`flex flex-col gap-1 pl-5 text-body text-muted ${List === "ul" ? "list-disc" : "list-decimal"}`}
    >
      {block.items.map((text, i) => (
        <li key={i}>{inline(text)}</li>
      ))}
    </List>
  );
}

/** A link target the texts may use: a web or mail address, or a page of the site. */
const SAFE_HREF = /^(https:\/\/|mailto:|\/(?!\/))/i;

const LINK_CLASSES =
  "rounded text-brand-strong underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** **bold** (which may hold links) and [text](href "title") in a line; the rest as text. */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <strong key={m.index} className="font-semibold text-ink">
          {inline(m[1])}
        </strong>,
      );
    } else if (SAFE_HREF.test(m[3])) {
      out.push(
        m[3].startsWith("/") ? (
          <Link key={m.index} href={m[3]} className={LINK_CLASSES}>
            {m[2]}
          </Link>
        ) : (
          <a key={m.index} href={m[3]} className={LINK_CLASSES}>
            {m[2]}
          </a>
        ),
      );
    } else {
      out.push(m[2]); // an address the texts may not use: its words only
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
