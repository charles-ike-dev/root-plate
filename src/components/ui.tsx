import { StatusIcon, XIcon } from "./icons";

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-7 ${className}`}
    >
      {children}
    </div>
  );
}

export function ErrorBanner({ message, onClose }: { message: string; onClose?: () => void }) {
  return (
    <div
      role="alert"
      className="flex animate-rise items-start gap-3 rounded-2xl border border-bad/20 bg-bad-soft p-4 text-small text-ink"
    >
      <StatusIcon kind="alert" tone="bad" size="sm" className="mt-px" />
      <p className="flex-1 leading-relaxed">{message}</p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="-m-1 rounded-lg p-1 text-muted hover:text-ink"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
