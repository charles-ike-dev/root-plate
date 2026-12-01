"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckIcon } from "./icons";

/**
 * Toasts, from the Figma "Link copied" message: an ink pill with a tick and a short
 * line of small-b text, 12px under the header, that disappears by itself.
 * Mount <ToastProvider> once (in the root layout) and call `useToast()("Link copied")`.
 *
 * - Announced through a role="status" live region that is always in the page. While a
 *   Dialog or Sheet is open the page behind is inert, so the overlay renders its own
 *   <ToastAnnouncer /> and the message is announced from there.
 * - The visible toast is a popover, so it shows in the browser's top layer, above an
 *   open Dialog or Sheet (a z-index can't beat the top layer). Browsers without the
 *   Popover API show it as a fixed element instead.
 */
type Toast = { id: number; message: string };

const ToastContext = createContext<{
  show: (message: string) => void;
  dismiss: () => void;
  toast: Toast | null;
}>({ show: () => {}, dismiss: () => {}, toast: null });

/** Returns a function that shows a toast. */
export const useToast = () => useContext(ToastContext).show;

/** Returns a function that hides the current toast (Dialog uses it when opening). */
export const useDismissToast = () => useContext(ToastContext).dismiss;

/** How long a toast stays, in milliseconds. */
export const TOAST_MS = 3000;

let nextId = 1;

const supportsPopover = (el: HTMLElement | null): el is HTMLElement =>
  !!el && typeof el.showPopover === "function";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  // A new id each time, so the same message twice is shown and announced twice.
  const show = useCallback((message: string) => setToast({ id: nextId++, message }), []);
  const dismiss = useCallback(() => setToast(null), []);
  const popover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toast) return;
    const p = popover.current;
    if (supportsPopover(p)) {
      // Re-show so this toast is the newest in the top layer, above any open dialog.
      if (p.matches(":popover-open")) p.hidePopover();
      p.showPopover();
    }
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => {
      clearTimeout(t);
      if (supportsPopover(p) && p.matches(":popover-open")) p.hidePopover();
    };
  }, [toast]);

  return (
    <ToastContext.Provider value={{ show, dismiss, toast }}>
      {children}
      <ToastAnnouncer />
      {/* What people see. Hidden from screen readers, which hear the live region. */}
      <div
        ref={popover}
        popover="manual"
        aria-hidden="true"
        // overflow-visible: a popover is overflow:auto by default, which would clip the shadow.
        className="pointer-events-none fixed inset-x-4 top-[68px] bottom-auto z-50 m-0 mx-auto w-auto max-w-sm overflow-visible border-0 bg-transparent p-0"
      >
        {toast && (
          <div
            key={toast.id}
            // The transparent border becomes a visible edge in High Contrast mode.
            className="flex w-full animate-rise items-center gap-2.5 rounded-[14px] border border-transparent bg-ink px-4 py-3 text-small-b text-surface shadow-card"
          >
            {/* Decorative, as in the Figma toast: the words say what happened. */}
            <CheckIcon className="size-4.5" />
            <span className="min-w-0 flex-1">{toast.message}</span>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * The live region that announces toasts. One is in the ToastProvider; Dialog and
 * Sheet render one more inside themselves, because a modal makes the rest of the page
 * inert. The keyed child makes a repeated message a new announcement.
 */
export function ToastAnnouncer() {
  const { toast } = useContext(ToastContext);
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {toast && <p key={toast.id}>{toast.message}</p>}
    </div>
  );
}
