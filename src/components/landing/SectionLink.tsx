"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { LandingSectionId } from "@/components/landing/sections";

/**
 * A link to one of the landing page's blocks, or to its top ("top": the wordmark).
 *
 * A Next `Link`, not a plain `<a>`: a plain fragment link adds a history entry the app
 * router can't restore, so Back onto it from another page would leave that page showing
 * under the landing URL. Next's own scrolling is off (it only scrolls when the hash
 * changes, so a second click on the same link did nothing); instead, once the client
 * navigation happens (`onNavigate`: never for a click that opens a new tab), this
 * scrolls the block into view, clear of the sticky bar (the page's scroll padding), and
 * moves focus to it, for keyboards and screen readers. Without JavaScript it is a plain
 * link, and so is a click before the page has hydrated (its entry then has the Back
 * problem above; accepted, as the window is short).
 */
export function SectionLink({
  id,
  className,
  children,
}: {
  id: LandingSectionId | "top";
  className?: string;
  children: ReactNode;
}) {
  // "top": this page itself, wherever it lives (/welcome now, / later: ROO-110).
  const pathname = usePathname();
  return (
    <Link
      href={id === "top" ? pathname : `#${id}`}
      scroll={false}
      className={className}
      onNavigate={() =>
        // After the navigation is committed.
        requestAnimationFrame(() => {
          if (id === "top") return window.scrollTo({ top: 0 });
          const block = document.getElementById(id);
          block?.scrollIntoView();
          block?.focus({ preventScroll: true });
        })
      }
    >
      {children}
    </Link>
  );
}
