"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/Button";
import { COOKIE_NOTICE_KEY, LEGAL_PAGES_READY, PRIVACY_LINK } from "@/lib/site";

/**
 * The cookie notice (Figma 56 · ROO-111), shown until the person presses OK, once per
 * browser. Only essential cookies are used (sign-in, the free analysis), so UK rules
 * need a notice, not a choice. If analytics or any non-essential cookie is ever added,
 * this must become a real consent choice (reopen ROO-111).
 *
 * Its dismissal is kept in localStorage (COOKIE_NOTICE_KEY), which isn't a cookie.
 * Where storage is blocked, OK still hides it until the page is left.
 */

let dismissedHere = false;
const listeners = new Set<() => void>();

function isDismissed() {
  if (dismissedHere) return true;
  try {
    return localStorage.getItem(COOKIE_NOTICE_KEY) === "ok";
  } catch {
    return false;
  }
}

/**
 * Hides the notice. Focus goes to the page's main content, so a keyboard or screen reader
 * user carries on from the page rather than from the top.
 */
function dismiss() {
  // The visible one: Next keeps pages left behind in the document, hidden.
  const shown = [...document.querySelectorAll<HTMLElement>("main")].filter(
    (el) => el.getClientRects().length,
  );
  const main = shown.find((el) => el.id === "main") ?? shown[0];
  if (main) {
    if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
    main.focus({ preventScroll: true });
  }
  dismissedHere = true;
  try {
    localStorage.setItem(COOKIE_NOTICE_KEY, "ok");
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // OK in another tab hides it here too.
  const onStorage = (e: StorageEvent) => e.key === COOKIE_NOTICE_KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

// Floating as in Figma: 16px from the edges on phones, 520px wide and 40px from the
// bottom left from tablets up (sm, 40rem). In the page: at its end, as wide as the content.
// besideNoAction() works out the same box: keep the two in step (a browser test checks).
const FLOATING = "fixed inset-x-4 bottom-4 z-40 sm:right-auto sm:bottom-10 sm:left-10 sm:w-[520px]";
const IN_PAGE = "mx-4 mb-6 sm:mx-auto sm:w-full sm:max-w-flow";

/**
 * Whether any of the page's main actions (data-main-action) shares the floating card's
 * columns. Scrolling brings anything down to the bottom of the window, so the card may
 * float only beside the actions, never above or below them: then no scroll position,
 * animation or change of height can put one under it.
 */
function besideNoAction() {
  const wide = window.matchMedia("(min-width: 40rem)").matches;
  const left = wide ? 40 : 16;
  const right = wide ? 40 + 520 : window.innerWidth - 16;
  return ![...document.querySelectorAll<HTMLElement>("[data-main-action]")].some((el) => {
    // Where it sits in the window across (the transforms used here only move things up
    // and down); a hidden one (a page Next keeps, hidden) has no box.
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    return r.left < right && left < r.right;
  });
}

export function CookieNotice() {
  // The server (and the first paint) treats it as dismissed, so it never flashes for
  // someone who already pressed OK.
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
  const card = useRef<HTMLElement>(null);
  const [floating, setFloating] = useState(false);
  const [height, setHeight] = useState(0);

  // It floats only beside the page's main actions; otherwise it ends the page. Decided
  // before the first paint, and again, before the next paint, when the page's content
  // changes (another page, or a flow step) or the window does.
  useLayoutEffect(() => {
    if (dismissed) return;
    // Renders only when the answer changes, so most checks are one layout read.
    let current: boolean | null = null;
    const decide = () => {
      const next = besideNoAction();
      if (next === current) return;
      current = next;
      flushSync(() => setFloating(next));
    };
    // In this layout effect a plain update already lands before the first paint.
    const first = () => setFloating((current = besideNoAction()));
    first();
    // Mutation records arrive just after React commits, before the browser paints.
    const changed = new MutationObserver(decide);
    // Nodes added or removed, and pages or parts shown or hidden (Next keeps the pages
    // you leave and shows them again by changing their style).
    changed.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden"],
    });
    window.addEventListener("resize", decide);
    return () => {
      changed.disconnect();
      window.removeEventListener("resize", decide);
    };
  }, [dismissed]);

  // The card's height, for the room it needs at the end of the page while it floats.
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const sized = new ResizeObserver(() => setHeight(el.offsetHeight));
    sized.observe(el);
    return () => sized.disconnect();
  }, [dismissed]);

  if (dismissed) return null;

  return (
    <>
      {/* While it floats, room at the end of the page, so nothing stays hidden under it. */}
      {floating && (
        <div aria-hidden className="shrink-0 print:hidden" style={{ height: height + 56 }} />
      )}
      <section
        ref={card}
        aria-labelledby="cookie-notice-title"
        className={`space-y-3 rounded-[20px] border border-line bg-surface p-5 shadow-card print:hidden ${floating ? FLOATING : IN_PAGE}`}
      >
        <h2 id="cookie-notice-title" className="text-label text-ink">
          Cookies on Rootplate
        </h2>
        <p className="text-small text-muted">
          We use only the cookies needed to keep you signed in and to remember your free analysis.
          We don&apos;t use advertising cookies.
        </p>
        <div className="flex items-center gap-4">
          <Button size="small" onClick={dismiss}>
            OK
          </Button>
          {LEGAL_PAGES_READY && (
            <Link
              href={PRIVACY_LINK.href}
              className="rounded text-small-b text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {PRIVACY_LINK.label}
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
