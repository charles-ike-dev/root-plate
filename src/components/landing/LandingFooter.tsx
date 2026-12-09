import Link from "next/link";
import { DISCLAIMER_TEXT } from "@/components/Disclaimer";
import { SectionLink } from "@/components/landing/SectionLink";
import { Wordmark } from "@/components/Wordmark";
import { LEGAL_LINKS, LEGAL_PAGES_READY, SUPPORT_EMAIL } from "@/lib/site";

const link =
  "rounded-lg text-small-b text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * The landing page's footer (Figma Footer, ROO-117 · 56.4), made of the app shell's
 * shared parts: the wordmark, the legal links (LEGAL_LINKS: Privacy policy, Terms, Refund
 * policy, once the pages exist), the support address (once it is set) and the health
 * disclaimer (DISCLAIMER_TEXT). It stands in for the shell's SiteFooter on this page
 * (globals.css hides that one here, through :has(), so a browser without it shows both),
 * so the disclaimer isn't shown twice, and unlike it shows on phones too, as the mobile
 * frame does. Links stack on phones. The copyright line is the design's (year and holder
 * for the owner to confirm with the company details, ROO-113).
 */
export function LandingFooter() {
  return (
    <footer data-landing-footer className="border-t border-line bg-bg">
      <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-10 lg:px-8 lg:py-12 xl:px-0">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:gap-10">
          <Wordmark variant="quiet" className="text-wordmark-lg text-brand" />
          <nav aria-label="Footer" className="lg:flex-1">
            <ul role="list" className="flex flex-col gap-3 lg:flex-row lg:justify-end lg:gap-7">
              <li>
                <SectionLink id="how-it-works" className={link}>
                  How it works
                </SectionLink>
              </li>
              <li>
                <SectionLink id="estimates" className={link}>
                  About the estimates
                </SectionLink>
              </li>
              {LEGAL_PAGES_READY &&
                LEGAL_LINKS.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href} className={link}>
                      {label}
                    </Link>
                  </li>
                ))}
              {/* As site.ts says: nothing shows the address before the legal pages ship. */}
              {LEGAL_PAGES_READY && SUPPORT_EMAIL && (
                <li>
                  <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>
                    Contact
                  </a>
                </li>
              )}
            </ul>
          </nav>
        </div>
        <p className="text-caption text-muted">{DISCLAIMER_TEXT}</p>
        <p className="text-caption text-muted">© 2026 Rootplate. Made in the UK.</p>
      </div>
    </footer>
  );
}
