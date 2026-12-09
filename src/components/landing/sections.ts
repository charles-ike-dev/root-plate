/**
 * The landing page's blocks that the navigation links to (Figma "Desktop / Landing
 * page", ROO-110 · 56), in page order (Figma's nav put Pricing before About the
 * estimates; the page has them the other way round, and the nav follows the page).
 * Each block is a `<section id={id}>`. Not "about-the-estimates": that id is the page's
 * disclaimer's (on this page the note in AboutEstimates, elsewhere components/Disclaimer),
 * which "About the estimates" links from the app's header reach.
 */
export const LANDING_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "features", label: "Features" },
  { id: "estimates", label: "About the estimates" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
] as const;

export type LandingSectionId = (typeof LANDING_SECTIONS)[number]["id"];

/** Where every "try it" button goes: the free guest analysis (the flow's start). */
export const START_HREF = "/";
