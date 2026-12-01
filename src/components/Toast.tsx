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
 * The live region is always in the page, so screen readers announce each message.
 * The visible toast is a popover, so it shows in the browser's top layer, above an
 * open Dialog or Sheet (a z-index can't beat the top layer).
 */
const ShowToast = createContext<(message: string) => void>(() => {});

/** Returns a function that shows a toast. */
export const useToast = () => useContext(ShowToast);

/** How long a toast stays, in milliseconds. */
export const TOAST_MS = 3000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => setToast({ id: Date.now(), message }), []);

  const popover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = popover.current;
    if (!toast) return;
    // Re-show so this toast is the newest in the top layer, above any open dialog.
    if (p?.matches(":popover-open")) p.hidePopover();
    p?.showPopover?.();
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => {
      clearTimeout(t);
      if (p?.matches(":popover-open")) p.hidePopover();
    };
  }, [toast]);

  return (
    <ShowToast.Provider value={show}>
      {children}
      {/* What screen readers announce. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {toast?.message}
      </div>
      {/* What people see. Hidden from screen readers, which hear the region above. */}
      <div
        ref={popover}
        popover="manual"
        aria-hidden="true"
        className="pointer-events-none inset-x-4 top-[68px] bottom-auto m-0 mx-auto w-auto max-w-sm border-0 bg-transparent p-0"
      >
        {toast && (
          <div
            key={toast.id}
            className="flex w-full animate-rise items-center gap-2.5 rounded-[14px] bg-ink px-4 py-3 text-small-b text-surface shadow-card"
          >
            <CheckIcon className="size-4.5" />
            <span className="min-w-0 flex-1">{toast.message}</span>
          </div>
        )}
      </div>
    </ShowToast.Provider>
  );
}
