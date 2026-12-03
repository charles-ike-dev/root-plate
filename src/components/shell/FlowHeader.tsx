import type { ReactNode } from "react";
import { ArrowLeftIcon, XIcon } from "@/components/icons";

const iconButton =
  "grid size-10 shrink-0 place-items-center rounded-xl text-ink transition hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand";

/**
 * The header inside the analysis flow on phones and tablets, from Header/Mobile Flow:
 * 56px with a back button, the step's title and, on the right, the step's action
 * (by default a close button that leaves the flow). Desktop keeps the guest header.
 * The 40px icon-only buttons are styled plain buttons, like the Dialog's Close.
 */
export function FlowHeader({
  title,
  onBack,
  onClose,
  action,
  className = "",
}: {
  title: ReactNode;
  onBack: () => void;
  /** Leaves the flow (the close button). Not needed when `action` replaces it. */
  onClose?: () => void;
  /** A step's own right-hand action, in place of the close button. */
  action?: ReactNode;
  className?: string;
}) {
  return (
    // The height includes the bottom border, as Figma draws it inside the frame.
    <header
      className={`sticky top-0 z-10 flex h-14 items-center border-b border-line bg-bg px-2 ${className}`}
    >
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        // useFocusOnStep: a question this Back reopens takes focus from it.
        data-flow-back
        className={iconButton}
      >
        <ArrowLeftIcon className="size-5" />
      </button>
      <h1 className="min-w-0 flex-1 truncate px-1 text-center text-label text-ink">{title}</h1>
      {action ??
        (onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close and start again"
            className={iconButton}
          >
            <XIcon className="size-5" />
          </button>
        ))}
    </header>
  );
}
