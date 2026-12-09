import { DISCLAIMER_SECTION } from "@/components/Disclaimer";
import { CheckIcon } from "@/components/icons";
import { LandingBlock } from "@/components/landing/LandingBlock";

/**
 * The note on accuracy. It says everything the in-app disclaimer says (DISCLAIMER_TEXT in
 * components/Disclaimer.tsx: a test keeps the two in step), in the landing page's voice:
 * Figma's two sentences, plus the 20 to 40 per cent and the advice to see a professional.
 */
export const ESTIMATES_NOTE =
  "Rootplate gives estimates for general information only. Calories from photos can be off by 20 to 40 per cent. It is not medical or nutritional advice, and it is not a reliable allergen check. Speak to a doctor or registered dietitian for personal guidance.";

const PROMISES = [
  "Calories shown as a range, never a false exact number",
  "A confidence level on every food we identify",
  // What the app does: Figma said "anything", and that fixes improve results at once,
  // but only renamed foods are saved, and help other meals once an admin approves them.
  "You can correct a food’s name or portion, and approved name fixes improve future results",
];

/**
 * "About the estimates" (Figma About the estimates, ROO-115 · 56.2): a soft green band
 * with the note on accuracy beside three promises (stacked on phones).
 */
export function AboutEstimates() {
  return (
    <LandingBlock id="estimates" className="pb-12 lg:pb-22">
      {/* The page's disclaimer, at every width: the target of "About the estimates" links
          from elsewhere (findSection and the fragment), like components/Disclaimer; the
          whole band, so they land on its heading (data-landing-anchor: clear of the bar
          without :has() too, globals.css). */}
      <div
        id={DISCLAIMER_SECTION}
        data-section={DISCLAIMER_SECTION}
        data-landing-anchor
        className="flex flex-col gap-5 rounded-3xl bg-brand-soft p-6 lg:flex-row lg:items-center lg:gap-16 lg:rounded-[32px] lg:p-14"
      >
        <div className="flex flex-1 flex-col gap-2.5 text-ink">
          <h2 id="estimates-title" className="text-h2 lg:text-h1">
            Honest about what a photo can tell
          </h2>
          <p className="text-body">{ESTIMATES_NOTE}</p>
        </div>
        <ul className="flex flex-1 flex-col gap-3">
          {PROMISES.map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-body-m text-ink">
              {/* A list marker drawn as Figma does (a plain tick), not a status report. */}
              <CheckIcon className="size-4.5 shrink-0 text-brand-strong" />
              {line}
            </li>
          ))}
        </ul>
      </div>
    </LandingBlock>
  );
}
