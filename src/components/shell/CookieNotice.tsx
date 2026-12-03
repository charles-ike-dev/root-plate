"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/Button";
import { LEGAL_PAGES_READY, PRIVACY_LINK } from "@/lib/site";

/**
 * The cookie notice (Figma 56 · ROO-111), shown until the person presses OK, once per
 * browser. Only essential cookies are used (sign-in, the free analysis), so UK rules
 * need a notice, not a choice. If analytics or any non-essential cookie is ever added,
 * this must become a real consent choice (reopen ROO-111).
 *
 * Its dismissal is kept in localStorage, which isn't a cookie. Where storage is blocked,
 * OK still hides it until the page is left.
 */
export const COOKIE_NOTICE_KEY = "rootplate-cookie-notice";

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

function dismiss() {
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
const FLOATING = "fixed inset-x-4 bottom-4 z-40 sm:right-auto sm:bottom-10 sm:left-10 sm:w-[520px]";
const IN_PAGE = "mx-4 mb-6 sm:mx-auto sm:w-full sm:max-w-flow";

/** The gap between the floating card and the window's bottom (and left) edge. */
const edgeGap = () => (window.matchMedia("(min-width: 40rem)").matches ? 40 : 16);

/**
 * Whether the card, floating, would cover any of the page's main actions
 * (data-main-action), as the page looks scrolled to the top and settled. Worked out from
 * the window and the card's height, so it needs no extra render, and neither scrolling
 * nor an animation in progress can change it.
 */
function coversMainAction(height: number) {
  const gap = edgeGap();
  const card = {
    left: gap,
    right: gap === 40 ? gap + 520 : window.innerWidth - gap,
    top: window.innerHeight - gap - height,
    bottom: window.innerHeight - gap,
  };
  return [...document.querySelectorAll<HTMLElement>("[data-main-action]")].some((el) => {
    const r = layoutBox(el);
    if (!r.width || !r.height) return false;
    return (
      r.left < card.right &&
      card.left < r.left + r.width &&
      r.top < card.bottom &&
      card.top < r.top + r.height
    );
  });
}

/**
 * Where an element sits in the page, from its layout: unlike getBoundingClientRect, this
 * ignores transforms (a step still sliding in with animate-rise) and the scroll.
 */
function layoutBox(el: HTMLElement) {
  let top = 0;
  let left = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
    top += n.offsetTop;
    left += n.offsetLeft;
  }
  return { top, left, width: el.offsetWidth, height: el.offsetHeight };
}

export function CookieNotice() {
  // The server (and the first paint) treats it as dismissed, so it never flashes for
  // someone who already pressed OK.
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
  const card = useRef<HTMLElement>(null);
  const [place, setPlace] = useState({ floating: false, height: 0 });
  const pathname = usePathname();
  // The tallest the card has been at this window width: it is a little wider in the
  // page than floating, so deciding on its tallest keeps the choice from flip-flopping.
  const tallest = useRef({ width: 0, height: 0 });

  // It floats only where it leaves the page's main actions in view; otherwise it ends
  // the page. Checked before the first paint, whenever the page or window changes size
  // (an error banner pushing an action down, a rotated phone) and whenever the page's
  // content changes (another page, or a flow step, which changes the URL by itself).
  useLayoutEffect(() => {
    if (dismissed) return;
    const decide = () => {
      const el = card.current;
      if (!el) return;
      if (tallest.current.width !== window.innerWidth) {
        tallest.current = { width: window.innerWidth, height: 0 };
      }
      const height = Math.max(tallest.current.height, el.offsetHeight);
      tallest.current.height = height;
      const floating = !coversMainAction(height);
      setPlace((p) => (p.floating === floating && p.height === height ? p : { floating, height }));
    };
    // A ResizeObserver reports once as soon as it starts, before the first paint.
    const sized = new ResizeObserver(decide);
    sized.observe(document.body);
    // Content changes come in bursts (a render touches many nodes): one check a frame.
    let frame = 0;
    const changed = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(decide);
    });
    changed.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", decide);
    return () => {
      sized.disconnect();
      changed.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", decide);
    };
  }, [dismissed, pathname]);

  if (dismissed) return null;

  return (
    <>
      {/* While it floats, room at the end of the page, so nothing stays hidden under it. */}
      {place.floating && (
        <div aria-hidden className="shrink-0 print:hidden" style={{ height: place.height + 56 }} />
      )}
      <section
        ref={card}
        aria-labelledby="cookie-notice-title"
        className={`space-y-3 rounded-[20px] border border-line bg-surface p-5 shadow-card print:hidden ${place.floating ? FLOATING : IN_PAGE}`}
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
