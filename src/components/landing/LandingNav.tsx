import Link from "next/link";
import { Button } from "@/components/Button";
import { Wordmark } from "@/components/Wordmark";
import { SIGN_IN_READY } from "@/lib/site";
import { SectionLink } from "@/components/landing/SectionLink";
import { LANDING_SECTIONS, START_HREF } from "@/components/landing/sections";

// Each element sets its own radius: two radius classes on one element can't be ordered.
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * The landing page's navigation (Figma Nav, ROO-114 · 56.1): on desktop the wordmark,
 * links to the page's blocks, "Sign in" and "Try it free" (73px with its border); on
 * phones and tablets the wordmark and "Try it free" (61px). The page's scroll padding
 * keeps blocks and focused controls clear of this sticky bar.
 */
export function LandingNav() {
  return (
    // Its height (border included) is --landing-bar (globals.css), which the page also
    // scrolls clear of; 61px (in rem) where :has() isn't supported.
    <header
      data-landing-nav
      className="sticky top-0 z-10 h-[var(--landing-bar,3.8125rem)] border-b border-line bg-bg"
    >
      <div className="mx-auto flex h-full w-full max-w-page items-center justify-between gap-4 px-4 sm:gap-10 lg:px-8 xl:px-0">
        <SectionLink id="top" className={`flex rounded-lg ${focus}`}>
          {/* 28px at every width: the landing frames, unlike the app's header, keep it. */}
          <Wordmark variant="quiet" className="text-wordmark-lg text-brand" />
        </SectionLink>
        <nav aria-label="Sections" className="hidden flex-1 lg:block">
          <ul className="flex gap-8">
            {LANDING_SECTIONS.map(({ id, label }) => (
              <li key={id}>
                <SectionLink
                  id={id}
                  className={`rounded-lg text-label text-muted hover:text-ink ${focus}`}
                >
                  {label}
                </SectionLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-5">
          {/* Waits for the sign-in page (ROO-67), as the app's header does. */}
          {SIGN_IN_READY && (
            <Link
              href="/sign-in"
              className={`hidden rounded-lg text-label text-ink lg:block ${focus}`}
            >
              Sign in
            </Link>
          )}
          <Button href={START_HREF} size="small">
            Try it free
          </Button>
        </div>
      </div>
    </header>
  );
}
