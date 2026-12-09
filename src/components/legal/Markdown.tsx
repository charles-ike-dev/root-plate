import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { SAFE_HREF } from "@/lib/legal";

/**
 * The Markdown the legal texts use (src/content/legal), drawn as React elements, so no
 * text can inject HTML (ROO-112 · 57): "## " and "### " headings, "- " (or "* ") and
 * "1. " lists (an item may wrap onto more lines, or go on after a blank line when
 * indented; a blank line between items keeps one list; a numbered list keeps its first
 * number), paragraphs (lines joined), **bold**, *italics*, \* escapes and
 * [links](https://…, mailto:…, /a-page). A heading, a bullet or a list starting at 1 may
 * follow a paragraph without a blank line. Anything else stays plain text: no nested
 * lists, "# " or "#### " headings, "+ " bullets, rules (---) or underlined headings.
 * Each "## " heading starts a section, as in the Figma template.
 */

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h3"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number };

type Section = { heading?: string; blocks: Block[] };

const H2 = /^##\s+(.+)$/;
const H3 = /^###\s+(.+)$/;
const BULLET = /^[-*]\s+(\S.*)$/;
const NUMBERED = /^(\d{1,9})[.)]\s+(\S.*)$/;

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
    const indented = /^\s/.test(raw);
    const h2 = line.match(H2);
    const h3 = line.match(H3);
    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    // A numbered line is the next item of a numbered list, or starts one where nothing is
    // open; after a paragraph (or a bullet list, past a blank line) only from 1, as in
    // CommonMark. Otherwise it is wrapped text: "2026. From then on" in a paragraph or a
    // bullet stays there.
    const numberedItem =
      numbered &&
      (!open ||
        open.kind === "ol" ||
        (numbered[1] === "1" && (open.kind === "p" || (open.kind === "ul" && blank))));
    const startsList = bullet || numberedItem;
    if (h2) {
      sections.push({ heading: h2[1], blocks: [] });
      open = null;
    } else if (h3) {
      blocks().push({ kind: "h3", text: h3[1] });
      open = null;
    } else if (startsList) {
      const text = bullet ? bullet[1] : numbered![2];
      const kind = bullet ? "ul" : "ol";
      if (open && open.kind === kind) open.items.push(text);
      else {
        open =
          kind === "ul"
            ? { kind, items: [text] }
            : { kind, items: [text], start: Number(numbered![1]) };
        blocks().push(open);
      }
    } else if (open && open.kind !== "p" && (!blank || indented)) {
      // A wrapped list item, or (indented after a blank line) more of the same item.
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
  const items = block.items.map((text, i) => <li key={i}>{inline(text)}</li>);
  const classes = "flex flex-col gap-1 pl-5 text-body text-muted";
  return block.kind === "ul" ? (
    <ul key={key} className={`${classes} list-disc`}>
      {items}
    </ul>
  ) : (
    <ol
      key={key}
      start={block.start === 1 ? undefined : block.start}
      className={`${classes} list-decimal`}
    >
      {items}
    </ol>
  );
}

const LINK_CLASSES =
  "rounded text-brand-strong underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * A line's inline Markdown: \* escapes, **bold** and *italics* (either may hold links),
 * and [text](href "title"); the rest as text.
 */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern =
    /\\([\\*_[\]()`])|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*([^*\s](?:[^*]*[^*\s])?)\*/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [, escaped, bold, label, href, italic] = m;
    if (escaped !== undefined) {
      out.push(escaped);
    } else if (bold !== undefined) {
      out.push(
        <strong key={m.index} className="font-semibold text-ink">
          {inline(bold)}
        </strong>,
      );
    } else if (italic !== undefined) {
      out.push(<em key={m.index}>{inline(italic)}</em>);
    } else if (SAFE_HREF.test(href)) {
      out.push(
        href.startsWith("/") ? (
          <Link key={m.index} href={href} className={LINK_CLASSES}>
            {inline(label)}
          </Link>
        ) : (
          <a key={m.index} href={href} className={LINK_CLASSES}>
            {inline(label)}
          </a>
        ),
      );
    } else {
      // An address the texts may not use (the build refuses it once live): its words only.
      out.push(<Fragment key={m.index}>{inline(label)}</Fragment>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
