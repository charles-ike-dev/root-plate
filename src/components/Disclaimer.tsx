import { InfoIcon } from "./icons";

/** The health disclaimer every result needs (Figma Disclaimer and Footer/Desktop). */
export const DISCLAIMER_TEXT =
  "Estimates for general information only. Calories from photos can be off by 20 to 40 per cent. Not medical or nutritional advice, and not a reliable allergen check. Speak to a doctor or registered dietitian for personal guidance.";

/** The page section the header's "About the estimates" link scrolls to. */
export const DISCLAIMER_SECTION = "about-the-estimates";

/**
 * The disclaimer inside the content, from the Figma Disclaimer component (caption text,
 * 16px info icon). On desktop the footer shows it instead (see SiteFooter), so screens
 * render this one below lg only.
 */
export function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p
      // The id also lets the browser's own fragment jump reach it (no JavaScript needed);
      // one disclaimer per screen, so it stays unique.
      id={DISCLAIMER_SECTION}
      data-section={DISCLAIMER_SECTION}
      className={`flex scroll-mt-24 gap-2 text-caption text-muted ${className}`}
    >
      <InfoIcon className="size-4 shrink-0" />
      <span>{DISCLAIMER_TEXT}</span>
    </p>
  );
}
