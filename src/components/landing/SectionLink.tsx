"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import type { LandingSectionId } from "@/components/landing/sections";
import { withoutNextKeys } from "@/lib/next-history";
import { scrollBehavior } from "@/lib/sections";

/**
 * A link to one of the landing page's blocks, or to its top ("top": the wordmark).
 *
 * A block's link is a Next `Link`, not a plain `<a>`: a plain fragment link adds a
 * history entry the app router can't restore, so Back onto it from another page would
 * leave that page showing under the landing URL. Next's own scrolling is off (it only
 * scrolls when the hash changes, so a second click on the same link did nothing);
 * instead, once the client navigation happens (`onNavigate`: never for a click that
 * opens a new tab), this scrolls the block into view, clear of the sticky bar (the
 * page's scroll padding), and moves focus to it, for keyboards and screen readers.
 * Without JavaScript it is a plain link, and so is a click before the page has hydrated
 * (its entry then has the Back problem above; accepted, as the window is short).
 *
 * "top" only scrolls up: no navigation, so the address (its query too) stays as it is.
 *
 * `data-ready` marks a hydrated link (the browser tests wait for it before clicking).
 */
const noChange = () => () => {};

export function SectionLink({
  id,
  className,
  children,
}: {
  id: LandingSectionId | "top";
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // False on the server and while hydrating, true after: the page is interactive.
  const ready = useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );

  if (id === "top") {
    const toTop = (e: MouseEvent) => {
      // A modified click (new tab or window) keeps the plain link.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
      // Drop a block's #hash, so a refresh or a copied link opens at the top too (without
      // Next's keys in the state, so its router takes the new address as well).
      history.replaceState(withoutNextKeys(history.state), "", location.pathname + location.search);
    };
    return (
      <a href={pathname} className={className} onClick={toTop} data-ready={ready || undefined}>
        {children}
      </a>
    );
  }
  return (
    <Link
      href={`#${id}`}
      scroll={false}
      className={className}
      data-ready={ready || undefined}
      onNavigate={() =>
        // In the next frame: the block scrolls and takes focus as the address changes
        // (Next commits the new hash in a transition, which may land a moment later).
        requestAnimationFrame(() => {
          const block = document.getElementById(id);
          block?.scrollIntoView({ behavior: scrollBehavior() });
          block?.focus({ preventScroll: true });
        })
      }
    >
      {children}
    </Link>
  );
}
