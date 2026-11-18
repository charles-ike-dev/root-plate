import Link from "next/link";
import { AlertIcon, BookIcon, LeafIcon, XIcon } from "./icons";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-[15px] font-semibold transition " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand " +
  "disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]";

export const btn = {
  base,
  primary: `${base} bg-brand text-brand-ink shadow-sm hover:bg-brand-strong`,
  secondary: `${base} border border-line-strong bg-surface text-ink hover:border-ink/40 hover:bg-surface-2`,
  ghost: `${base} px-3 py-2 text-muted hover:bg-surface-2 hover:text-ink`,
};

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-7 ${className}`}>
      {children}
    </div>
  );
}

export function SiteHeader({ onHome }: { onHome?: () => void }) {
  const logo = (
    <>
      <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-ink shadow-sm">
        <LeafIcon className="size-5" />
      </span>
      <span className="text-lg font-bold tracking-tight">Food Health</span>
    </>
  );
  return (
    <header className="sticky top-0 z-10 border-b border-line/70 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-2xl items-center justify-between px-4">
        {onHome ? (
          <button type="button" onClick={onHome} className="flex items-center gap-2.5 rounded-xl">
            {logo}
          </button>
        ) : (
          <Link href="/" className="flex items-center gap-2.5 rounded-xl">
            {logo}
          </Link>
        )}
        <Link
          href="/corrections"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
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
      className="flex animate-rise items-start gap-3 rounded-2xl border border-bad/20 bg-bad-soft p-4 text-sm text-ink"
    >
      <AlertIcon className="mt-px size-5 text-bad" />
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
