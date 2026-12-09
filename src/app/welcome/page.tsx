import type { Metadata } from "next";
import { AboutEstimates } from "@/components/landing/AboutEstimates";
import { Faq } from "@/components/landing/Faq";
import { Features } from "@/components/landing/Features";
import { FinalCta } from "@/components/landing/FinalCta";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingNav } from "@/components/landing/LandingNav";
import { Pricing } from "@/components/landing/Pricing";
import { SITE_TITLE } from "@/lib/site";

/**
 * The marketing landing page (ROO-110 · 56), built block by block: the navigation and
 * hero (56.1), How it works, Features and About the estimates (56.2), Pricing (56.3), and
 * the FAQ, final call to action and footer (56.4): every block of the design. It lives at
 * /welcome, unlinked and kept out of search results, until every block is built; then
 * ROO-110 moves it to / for new visitors (the analysis start moves with it) and 56.5
 * adds its search and sharing metadata.
 */
export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  // Kept out of results until it moves to /, but its links (to /, the legal pages) are followed.
  robots: { index: false, follow: true },
};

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
        <Faq />
        <FinalCta />
      </main>
      <LandingFooter />
    </>
  );
}
