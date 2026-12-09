import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The Markdown the legal texts use (src/content/legal), drawn as React elements, so no
 * text can inject HTML (ROO-112 · 57): "## " and "### " headings, "- " and "1. " lists,
 * paragraphs (lines joined), **bold** and [links](https://…, mailto:…, /a-page). Anything
 * else stays plain text. Each "## " heading starts a section, as in the Figma template.
 */
export function Markdown({ source }: { source: string }) {
  const sections: { heading?: string; blocks: ReactNode[] }[] = [{ blocks: [] }];
  for (const [i, block] of source.split(/\n\s*\n/).entries()) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    const h2 = lines[0].match(/^##\s+(.+)$/);
    if (h2) {
      sections.push({ heading: h2[1], blocks: [] });
      const rest = lines.slice(1);
      if (rest.length) sections.at(-1)!.blocks.push(renderBlock(rest, i));
      continue;
    }
    sections.at(-1)!.blocks.push(renderBlock(lines, i));
  }
  return (
    <>
      {sections.map(({ heading, blocks }, i) =>
        heading === undefined && !blocks.length ? null : (
          <section key={i} className="flex flex-col gap-1.5">
            {heading !== undefined && <h2 className="text-h3 text-ink">{inline(heading)}</h2>}
            {blocks}
          </section>
        ),
      )}
    </>
  );
}

function renderBlock(lines: string[], key: number): ReactNode {
  const h3 = lines[0].match(/^###\s+(.+)$/);
  if (h3) {
    return (
      <h3 key={key} className="mt-2 text-label text-ink">
        {inline(h3[1])}
      </h3>
    );
  }
  const bullet = /^[-*]\s+/;
  const numbered = /^\d+\.\s+/;
  const list = lines.every((l) => bullet.test(l))
    ? "ul"
    : lines.every((l) => numbered.test(l))
      ? "ol"
      : null;
  if (list) {
    const List = list;
    return (
      <List
        key={key}
        className={`flex flex-col gap-1 pl-5 text-body text-muted ${list === "ul" ? "list-disc" : "list-decimal"}`}
      >
        {lines.map((l, i) => (
          <li key={i}>{inline(l.replace(list === "ul" ? bullet : numbered, ""))}</li>
        ))}
      </List>
    );
  }
  return (
    <p key={key} className="text-body text-muted">
      {inline(lines.join(" "))}
    </p>
  );
}

/** A link target the texts may use: a web or mail address, or a page of the site. */
const SAFE_HREF = /^(https:\/\/|mailto:|\/(?!\/))/;

/** **bold** and [text](href) within a line; everything else as text. */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <strong key={m.index} className="font-semibold text-ink">
          {m[1]}
        </strong>,
      );
    } else if (SAFE_HREF.test(m[3])) {
      const cls =
        "rounded text-brand-strong underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
      out.push(
        m[3].startsWith("/") ? (
          <Link key={m.index} href={m[3]} className={cls}>
            {m[2]}
          </Link>
        ) : (
          <a key={m.index} href={m[3]} className={cls}>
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
