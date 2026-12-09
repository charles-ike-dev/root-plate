import type { ReactNode } from "react";
import type { LandingSectionId } from "@/components/landing/sections";

/**
 * One of the landing page's blocks that the navigation links to: a `<section>` with its
 * id (the link's target), named by its heading (`${id}-title`), and focusable by script
 * only, which SectionLink does after scrolling to it (a keyboard user then sees a ring).
 * The outer element takes the block's band (background, borders); the content sits in
 * the page's 1200px column with the frames' gutters.
 */
export function LandingBlock({
  id,
  className = "",
  innerClassName = "",
  children,
}: {
  id: LandingSectionId;
  /** The band: background, borders and vertical padding. */
  className?: string;
  /** The column's layout. */
  innerClassName?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      // Focused by the section links (SectionLink), never by Tab.
      tabIndex={-1}
      data-landing-section
      className={`focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${className}`}
    >
      <div className={`mx-auto w-full max-w-page px-4 lg:px-8 xl:px-0 ${innerClassName}`}>
        {children}
      </div>
    </section>
  );
}
