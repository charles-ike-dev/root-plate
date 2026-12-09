import Link from "next/link";
import { DISCLAIMER_SECTION, DISCLAIMER_TEXT } from "@/components/Disclaimer";
import { InfoIcon } from "@/components/icons";
import { LEGAL_LINKS, LEGAL_PAGES_READY } from "@/lib/site";

/**
 * The desktop footer, from Footer/Desktop: the health disclaimer in a bar across the
 * bottom (top border, the 1200px container, small text). Phones and tablets show the
 * disclaimer inside the content instead. The legal pages' links join it once the pages
 * exist (LEGAL_PAGES_READY). The landing page has its own footer (LandingFooter, from the
 * same parts), so this one is hidden there (globals.css).
 */
export function SiteFooter() {
  return (
    <footer
      data-section={DISCLAIMER_SECTION}
      data-site-footer
      // mt-auto: at the bottom of the window on pages shorter than it.
      className="mt-auto scroll-mt-24 border-t border-line bg-bg max-lg:hidden"
    >
      <div className="mx-auto flex w-full max-w-page items-start gap-3 px-8 py-6 xl:px-0">
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted" />
        <p className="min-w-0 flex-1 text-small text-muted">{DISCLAIMER_TEXT}</p>
        {LEGAL_PAGES_READY && (
          <nav aria-label="Legal" className="flex shrink-0 gap-6">
            {LEGAL_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="rounded-lg text-small-b text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </footer>
  );
}
