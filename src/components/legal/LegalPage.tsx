import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/legal/Markdown";
import { GuestHeader } from "@/components/shell/GuestHeader";
import { formatDate } from "@/lib/format";
import { legalText, type LegalPage as Page } from "@/lib/legal";
import { NOINDEX } from "@/lib/seo";
import { LEGAL_PAGES_READY } from "@/lib/site";

/**
 * Whether the legal pages are shown: once the owner's real texts are in and the flag is on
 * (LEGAL_PAGES_READY, which also makes a draft fail the build), or in the browser tests'
 * own build (E2E_DEV_PAGES), which checks their layout on the drafts. Otherwise each page
 * is a 404, so no draft is ever live.
 */
export const legalPagesShown = () => LEGAL_PAGES_READY || process.env.E2E_DEV_PAGES === "1";

/** What each page is, for search results and shared links. */
const DESCRIPTIONS: Record<Page, string> = {
  privacy: "What Rootplate collects, how your meal photos are used, and your rights.",
  terms: "The terms for using Rootplate, its estimates, accounts and payments.",
  refunds: "How to cancel Plus and when you can get your money back.",
};

/** A page's metadata: its title and description, and noindex while it isn't live. */
export function legalMetadata(page: Page): Metadata {
  return {
    title: legalText(page).title,
    description: DESCRIPTIONS[page],
    ...(LEGAL_PAGES_READY ? {} : { robots: NOINDEX }),
  };
}

/** "Last updated" as people read it: a 2027-05-01 date as "1 May 2027", a draft as such. */
function updated(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(`${value}T12:00:00Z`);
  return /^draft$/i.test(value) ? "draft" : value;
}

/**
 * A legal page (Figma 57 Legal page template, ROO-112): the guest header, then in the
 * 720px column the title, "Last updated" and the text's sections, from its Markdown file
 * in src/content/legal (lib/legal.ts). Static: rendered when the app is built.
 */
export function LegalPage({ page }: { page: Page }) {
  if (!legalPagesShown()) notFound();
  const { title, lastUpdated, body } = legalText(page);
  return (
    <>
      <GuestHeader />
      <main className="flex-1">
        <article className="mx-auto flex w-full max-w-legal flex-col gap-7 px-4 py-8 lg:px-0 lg:py-14">
          <header className="flex flex-col gap-1">
            <h1 className="text-h1 text-ink">{title}</h1>
            <p className="text-small text-muted">Last updated: {updated(lastUpdated)}</p>
          </header>
          <Markdown source={body} />
        </article>
      </main>
    </>
  );
}
