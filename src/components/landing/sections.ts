/**
 * The landing page's blocks that the navigation links to (Figma "Desktop / Landing
 * page", ROO-110 · 56), in page order. Each block is a `<section id={id}>`. Not
 * "about-the-estimates": that id is the in-content disclaimer's (components/Disclaimer),
 * which the estimates block shows on phones.
 */
export const LANDING_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "features", label: "Features" },
  { id: "pricing", label: "Pricing" },
  { id: "estimates", label: "About the estimates" },
  { id: "faq", label: "FAQ" },
] as const;

export type LandingSectionId = (typeof LANDING_SECTIONS)[number]["id"];

/** Where every "try it" button goes: the free guest analysis (the flow's start). */
export const START_HREF = "/";
