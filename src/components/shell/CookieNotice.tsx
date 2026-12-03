"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/Button";
import { LEGAL_LINKS, LEGAL_PAGES_READY } from "@/lib/site";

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

const PRIVACY = LEGAL_LINKS.find((l) => l.label === "Privacy policy")!;

export function CookieNotice() {
  // The server (and the first paint) treats it as dismissed, so it never flashes for
  // someone who already pressed OK.
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
  if (dismissed) return null;

  return (
    <>
      {/* While it floats, room at the end of the page, so nothing stays hidden under it. */}
      <div aria-hidden className="hidden h-56 shrink-0 tall:block lg:block" />
      <section
        aria-labelledby="cookie-notice-title"
        // Floats over the page as in Figma where there's room: on desktop (beside the
        // start screen's photo card) and on screens at least 800px tall. On shorter phones
        // and tablets it ends the page instead, so it never covers the main action.
        className="z-40 mx-4 mb-6 space-y-3 rounded-[20px] border border-line bg-surface p-5 shadow-card sm:mx-auto sm:w-full sm:max-w-flow tall:fixed tall:inset-x-4 tall:bottom-4 tall:mx-0 tall:mb-0 tall:w-auto sm:tall:right-auto sm:tall:bottom-10 sm:tall:left-10 sm:tall:w-[520px] lg:fixed lg:right-auto lg:bottom-10 lg:left-10 lg:mx-0 lg:mb-0 lg:w-[520px] lg:max-w-none"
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
              href={PRIVACY.href}
              className="rounded text-small-b text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {PRIVACY.label}
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
