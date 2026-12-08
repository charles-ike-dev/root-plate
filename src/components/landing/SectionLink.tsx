"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { LandingSectionId } from "./sections";

/**
 * A link to one of the landing page's blocks. A Next `Link`, not a plain `<a>`: a plain
 * fragment link adds a history entry the app router can't restore, so Back onto it from
 * another page would leave that page showing under the landing URL. Next scrolls the
 * block into view (clear of the sticky bar: the page's scroll padding) and leaves focus
 * alone, so this moves focus to the block, for keyboards and screen readers. Without
 * JavaScript it is a plain fragment link.
 */
export function SectionLink({
  id,
  className,
  children,
}: {
  id: LandingSectionId;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={`#${id}`}
      className={className}
      onClick={() =>
        // After Next has scrolled: focus without scrolling again.
        requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }))
      }
    >
      {children}
    </Link>
  );
}
