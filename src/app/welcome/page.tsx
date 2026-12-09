import type { Metadata } from "next";
import { AboutEstimates } from "@/components/landing/AboutEstimates";
import { Features } from "@/components/landing/Features";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingBlock } from "@/components/landing/LandingBlock";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingNav } from "@/components/landing/LandingNav";
import { Pricing } from "@/components/landing/Pricing";
import { SITE_TITLE } from "@/lib/site";

/**
 * The marketing landing page (ROO-110 · 56), built block by block: the navigation and
 * hero (56.1), How it works, Features and About the estimates (56.2), Pricing (56.3). It lives at
 * /welcome, unlinked and kept out of search results, until every block is built; then
 * ROO-110 moves it to / for new visitors (the analysis start moves with it) and 56.5
 * adds its search and sharing metadata.
 */
export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  robots: { index: false },
};

/** The block still to build (56.4), with its Figma heading until then. */
const STUBS = [{ id: "faq", heading: "Questions people ask" }] as const;

export default function WelcomePage() {
  return (
    <>
      <LandingNav />
      {/* Clips the hero phone's shadow, which overhangs a phone-width screen. */}
      <main className="flex-1 overflow-x-clip">
        <LandingHero />
        <HowItWorks />
        <Features />
        <AboutEstimates />
        <Pricing />
        {STUBS.map(({ id, heading }) => (
          <LandingBlock key={id} id={id} className="py-12 lg:py-22">
            <h2 id={`${id}-title`} className="text-center text-h2 text-ink">
              {heading}
            </h2>
          </LandingBlock>
        ))}
      </main>
    </>
  );
}
