"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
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

const overlaps = (a: DOMRect, b: DOMRect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Whether the card, floating, covers any of the page's main actions (data-main-action). */
function coversMainAction(card: HTMLElement) {
  const box = card.getBoundingClientRect();
  return [...document.querySelectorAll("[data-main-action]")].some((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && overlaps(box, r);
  });
}

// Floating as in Figma: 16px from the edges on phones, 520px wide and 40px from the
// bottom left from tablets up. In the page: at its end, as wide as the content.
const FLOATING = "fixed inset-x-4 bottom-4 z-40 sm:right-auto sm:bottom-10 sm:left-10 sm:w-[520px]";
const IN_PAGE = "mx-4 mb-6 sm:mx-auto sm:w-full sm:max-w-flow";

/** "measure": laid out floating, to see whether it can float; then "float" or "page". */
type Placement = "measure" | "float" | "page";

export function CookieNotice() {
  // The server (and the first paint) treats it as dismissed, so it never flashes for
  // someone who already pressed OK.
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
  const card = useRef<HTMLElement>(null);
  const [placement, setPlacement] = useState<Placement>("measure");
  const pathname = usePathname();

  // It floats only where it leaves the page's main actions in view; otherwise it ends
  // the page. Measured before the first paint, and again on another page (another
  // layout) or when the window changes size.
  useLayoutEffect(() => {
    if (placement === "measure" && card.current) {
      setPlacement(coversMainAction(card.current) ? "page" : "float");
    }
  }, [placement, dismissed]);
  const [measuredFor, setMeasuredFor] = useState(pathname);
  if (measuredFor !== pathname) {
    setMeasuredFor(pathname);
    setPlacement("measure");
  }
  useEffect(() => {
    const remeasure = () => setPlacement("measure");
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, []);

  if (dismissed) return null;

  return (
    <>
      {/* While it floats, room at the end of the page, so nothing stays hidden under it. */}
      {placement === "float" && <div aria-hidden className="h-56 shrink-0 print:hidden" />}
      <section
        ref={card}
        aria-labelledby="cookie-notice-title"
        className={`space-y-3 rounded-[20px] border border-line bg-surface p-5 shadow-card print:hidden ${placement === "page" ? IN_PAGE : FLOATING}`}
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
