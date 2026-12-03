"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/Button";
import { COOKIE_NOTICE_KEY, LEGAL_PAGES_READY, PRIVACY_LINK } from "@/lib/site";

/**
 * The cookie notice (Figma 56 · ROO-111), shown until the person presses OK, once per
 * browser. Only essential cookies are used (sign-in, the free analysis), so UK rules
 * need a notice, not a choice. If analytics or any non-essential cookie is ever added,
 * this must become a real consent choice (reopen ROO-111).
 *
 * It sits at the top of the page, above the header: seen at once on a first visit,
 * first for the keyboard, and never over the page's actions. (Figma floats it at the
 * bottom, beside the redesigned start screen's actions; it can float there once the
 * start and flow redesigns, tickets 18–23, leave that room.)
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
 * Hides the notice. Focus moves on to the page (its main content, or else the header),
 * as the focused OK button goes away.
 */
function dismiss() {
  const shown = (el: HTMLElement | null) => (el?.getClientRects().length ? el : null);
  const next =
    shown(document.getElementById("main")) ??
    shown(document.querySelector<HTMLElement>("header a, header button"));
  next?.focus({ preventScroll: true });
  delete document.documentElement.dataset.cookieNotice;
  dismissedHere = true;
  try {
    localStorage.setItem(COOKIE_NOTICE_KEY, "ok");
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // OK in another tab hides it here too.
  // (No key: the storage was cleared.)
  const onStorage = (e: StorageEvent) =>
    (e.key === COOKIE_NOTICE_KEY || e.key === null) && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function CookieNotice() {
  // The server renders it, hidden until COOKIE_NOTICE_SCRIPT marks <html> (see there);
  // once hydrated, a dismissed notice is removed.
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => false);
  if (dismissed) return null;

  return (
    // Lined up with the header's content: a 16px gutter on phones, the 1200px page
    // width on desktop.
    <div className="mx-auto hidden w-full max-w-page px-4 pt-4 print:hidden lg:px-8 xl:px-0 [[data-cookie-notice=show]_&]:block">
      <section
        aria-labelledby="cookie-notice-title"
        className="space-y-3 rounded-[20px] border border-line bg-surface p-5 shadow-card sm:max-w-[520px]"
      >
        {/* Not a heading: it comes before the page's own h1. It names the region. */}
        <p id="cookie-notice-title" className="text-label text-ink">
          Cookies on Rootplate
        </p>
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
    </div>
  );
}
