import Link from "next/link";
import { BookIcon, StatusIcon, XIcon } from "./icons";
import { Wordmark } from "./Wordmark";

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

export function SiteHeader({ onHome }: { onHome?: () => void }) {
  const logo = <Wordmark variant="quiet" className="text-wordmark text-brand" />;
  return (
    <header className="sticky top-0 z-10 border-b border-line/70 bg-bg/80 backdrop-blur">
      {/* The desktop frames' 1200px content width, with a gutter until it fits. */}
      <div className="mx-auto flex h-16 w-full max-w-page items-center justify-between px-4 sm:px-6 xl:px-0">
        {onHome ? (
          <button type="button" onClick={onHome} className="flex items-center rounded-xl">
            {logo}
          </button>
        ) : (
          <Link href="/" className="flex items-center rounded-xl">
            {logo}
          </Link>
        )}
        <Link
          href="/admin/corrections"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-small font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <BookIcon className="size-4" />
          Corrections
        </Link>
      </div>
    </header>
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
