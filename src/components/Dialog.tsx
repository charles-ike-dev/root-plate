"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { XIcon } from "./icons";
import { ToastAnnouncer, useDismissToast } from "./Toast";

// The page behind doesn't scroll while any overlay is open. Counted, so closing one of
// two open overlays doesn't unlock the page under the other.
let scrollLocks = 0;
function lockScroll() {
  if (scrollLocks++ === 0) document.documentElement.style.overflow = "hidden";
}
function unlockScroll() {
  if (--scrollLocks === 0) document.documentElement.style.overflow = "";
}

/**
 * Dialog and Sheet, from the Figma email and share overlays.
 * - Dialog: centred, 480px wide, 32px padding, 24px radius, title, close button.
 * - Sheet: a bottom sheet on phones (grabber, 24px top corners, slides up) that
 *   becomes the same Dialog from the sm breakpoint.
 * Built on the native <dialog> opened with showModal(), so the rest of the page is
 * inert and focus stays inside. Escape and a tap on the backdrop call onClose, and
 * focus returns to the element that opened it.
 */
type OverlayProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Optional line under the title. */
  description?: ReactNode;
  children?: ReactNode;
};

export function Dialog(props: OverlayProps) {
  return <Overlay {...props} variant="dialog" />;
}

export function Sheet(props: OverlayProps) {
  return <Overlay {...props} variant="sheet" />;
}

function Overlay({
  open,
  onClose,
  title,
  description,
  children,
  variant,
}: OverlayProps & { variant: "dialog" | "sheet" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Whether the current press started on the backdrop: a drag from inside the panel
  // that ends on the backdrop also makes a click on <dialog>, and must not close it.
  const pressOnBackdrop = useRef(false);
  const releaseOnBackdrop = useRef(false);
  // Set when the parent closed us, so the close event doesn't call onClose again.
  const closingOnRequest = useRef(false);
  const dismissToast = useDismissToast();
  const titleId = useId();
  const descriptionId = useId();
  const sheet = variant === "sheet";

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!open) {
      if (d.open) {
        closingOnRequest.current = true;
        d.close();
      }
      return;
    }
    if (!d.open) {
      opener.current = document.activeElement as HTMLElement | null;
      // A toast from before would sit under this overlay; this one announces new ones.
      dismissToast();
      d.showModal();
    }
    lockScroll();
    return unlockScroll;
  }, [open, dismissToast]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Escape fires "cancel": keep the dialog controlled by the parent's `open`.
    const onCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    // If it closed without the parent asking (a form with method="dialog", or a close
    // the browser made without a cancel event), tell the parent, so `open` can't stay true.
    const onClosed = () => {
      opener.current?.focus?.();
      opener.current = null;
      if (closingOnRequest.current) closingOnRequest.current = false;
      else onCloseRef.current();
    };
    d.addEventListener("cancel", onCancel);
    d.addEventListener("close", onClosed);
    return () => {
      d.removeEventListener("cancel", onCancel);
      d.removeEventListener("close", onClosed);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      // A press and release both on the <dialog> itself (not its panel) is a backdrop tap.
      onPointerDown={(e) => {
        pressOnBackdrop.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        releaseOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const backdrop = e.target === e.currentTarget;
        // Keyboard "clicks" have no pointer press; only real backdrop taps close.
        if (backdrop && pressOnBackdrop.current && releaseOnBackdrop.current) onClose();
        pressOnBackdrop.current = releaseOnBackdrop.current = false;
      }}
      className={`max-h-none bg-transparent p-0 text-ink backdrop:bg-scrim open:flex ${
        sheet
          ? "m-0 mt-auto w-full max-w-none sm:m-auto sm:w-auto"
          : "m-auto w-full max-w-[calc(100vw-32px)] sm:w-auto"
      }`}
    >
      <div
        className={`flex max-h-[calc(100dvh-32px)] w-full flex-col gap-5 overflow-y-auto border-line bg-surface sm:w-[480px] sm:rounded-3xl sm:border sm:p-8 sm:shadow-card ${
          sheet
            ? "max-sm:max-h-[90dvh] max-sm:animate-sheet-up max-sm:gap-4 max-sm:rounded-t-3xl max-sm:border max-sm:border-b-0 max-sm:border-transparent max-sm:px-4 max-sm:pt-2.5 max-sm:pb-7 sm:animate-rise"
            : "animate-rise rounded-3xl border p-6 shadow-card sm:p-8"
        }`}
      >
        {sheet && (
          <div
            aria-hidden="true"
            className="mx-auto h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden"
          />
        )}
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 id={titleId} className="text-h2">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="text-small text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`-m-2 rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand ${
              sheet ? "max-sm:hidden" : ""
            }`}
          >
            <XIcon />
          </button>
        </div>
        {children}
        {/* The page behind is inert while this is open, so toasts are announced here. */}
        <ToastAnnouncer />
      </div>
    </dialog>
  );
}
