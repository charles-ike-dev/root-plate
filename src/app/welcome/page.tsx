import type { Metadata } from "next";
import { Disclaimer } from "@/components/Disclaimer";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingNav } from "@/components/landing/LandingNav";
import { LANDING_SECTIONS, type LandingSectionId } from "@/components/landing/sections";
import { SITE_TITLE } from "@/lib/site";

/**
 * The marketing landing page (ROO-110 · 56), built block by block: the navigation and
 * hero (56.1) so far. It lives at /welcome, unlinked and kept out of search results,
 * until every block is built; then ROO-110 moves it to / for new visitors (the analysis
 * start moves with it) and 56.5 adds its search and sharing metadata.
 */
export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  robots: { index: false },
};

/** Each block's heading (Figma), until its ticket builds the block (56.2 to 56.4). */
const HEADINGS: Record<LandingSectionId, string> = {
  "how-it-works": "From plate to answers in three steps",
  features: "Everything a meal can tell you",
  pricing: "Simple pricing",
  estimates: "About the estimates",
  faq: "Questions people ask",
};

export default function WelcomePage() {
  return (
    <>
      <LandingNav />
      {/* Clips the hero phone's shadow, which overhangs a phone-width screen. */}
      <main className="flex-1 overflow-x-clip">
        <LandingHero />
        {LANDING_SECTIONS.map(({ id }) => (
          <section
            key={id}
            id={id}
            aria-labelledby={`${id}-title`}
            // Focused by the section links (SectionLink), never by Tab.
            tabIndex={-1}
            data-landing-section
            className="mx-auto w-full max-w-page px-4 py-12 focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand lg:px-8 lg:py-22 xl:px-0"
          >
            <h2 id={`${id}-title`} className="text-center text-h2 text-ink">
              {HEADINGS[id]}
            </h2>
            {/* The hero shows a result: on phones and tablets the disclaimer goes with it
                (the desktop footer has it), until 56.2 builds this block. */}
            {id === "estimates" && <Disclaimer className="mx-auto mt-6 max-w-flow lg:hidden" />}
          </section>
        ))}
      </main>
    </>
  );
}
