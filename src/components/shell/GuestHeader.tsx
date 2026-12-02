"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { scrollToVisibleSection } from "@/lib/sections";
import { SIGN_IN_READY } from "@/lib/site";
import { Wordmark } from "@/components/Wordmark";
import { InfoIcon } from "@/components/icons";

/** Pages where the header shows no "Sign in" (the owner's rule): the auth pages. */
const AUTH_PATHS = ["/sign-in", "/sign-up", "/reset-password"];

/**
 * The desktop navigation. "How it works" and "About the estimates" point at the start
 * page's own sections until the landing page (ticket 56) has its own.
 */
export const NAV = [
  { href: "/", label: "Analyse a meal" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#about-the-estimates", label: "About the estimates" },
] as const;

/** Whether the header offers "Sign in" on this page. */
export function showSignIn(pathname: string, ready = SIGN_IN_READY): boolean {
  return ready && !AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Each element sets its own radius: two radius classes on one element can't be ordered.
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/**
 * The guest header, from Header/Mobile (56px: wordmark, "Sign in" and an info button)
 * and Header/Desktop (72px in the 1200px container: wordmark, navigation, "Sign in").
 * Inside the analysis flow, links to its own pages go through `onFlowLink`, so the
 * flow moves its steps itself (see lib/flow-store.ts); elsewhere they are plain links.
 */
export function GuestHeader({
  onFlowLink,
  className = "",
}: {
  /** Say, "max-lg:hidden" where a phone shows the flow header instead. */
  className?: string;
  /** "wordmark" starts again; "nav" shows a page or section of the flow. */
  onFlowLink?: (href: string, from: "wordmark" | "nav") => void;
}) {
  const pathname = usePathname();
  const inAnalysis = pathname === "/" || pathname.startsWith("/analyse");
  const flowLink = (href: string, from: "wordmark" | "nav" = "nav") => ({
    href,
    onClick: (e: MouseEvent) => {
      // A modified click (new tab or window) keeps the plain link.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (onFlowLink) {
        // The flow decides (it also ignores a tap that is part of a double tap).
        e.preventDefault();
        return onFlowLink(href, from);
      }
      // Elsewhere, a section already on this page (the footer's disclaimer) is scrolled
      // to rather than left for the start page.
      const section = href.split("#")[1];
      if (section && scrollToVisibleSection(section)) e.preventDefault();
    },
  });

  return (
    // The heights include the bottom border, as Figma draws it inside the frame.
    <header className={`sticky top-0 z-10 h-14 border-b border-line bg-bg lg:h-18 ${className}`}>
      <div className="mx-auto flex h-full w-full max-w-page items-center justify-between gap-14 px-4 lg:px-8 xl:px-0">
        <Link {...flowLink("/", "wordmark")} className={`flex items-center rounded-lg ${focus}`}>
          <Wordmark variant="quiet" className="text-wordmark text-brand lg:text-wordmark-lg" />
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-8 lg:flex">
          {NAV.map(({ href, label }) => {
            const current = href === "/" && inAnalysis;
            return (
              <Link
                key={href}
                {...flowLink(href)}
                aria-current={current ? "page" : undefined}
                className={`rounded-lg ${focus} ${
                  current ? "text-label text-ink" : "text-body-m text-muted hover:text-ink"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          {showSignIn(pathname) && (
            <Link
              href="/sign-in"
              className={`rounded-lg text-small-b text-brand-strong lg:text-label lg:text-ink ${focus}`}
            >
              Sign in
            </Link>
          )}
          <Link
            {...flowLink("/#about-the-estimates")}
            aria-label="About the estimates"
            className={`grid size-10 place-items-center rounded-xl text-ink hover:bg-surface-2 lg:hidden ${focus}`}
          >
            <InfoIcon className="size-5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
