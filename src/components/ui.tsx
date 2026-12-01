import Link from "next/link";
import { AlertIcon, BookIcon, XIcon } from "./icons";
import { Wordmark } from "./Wordmark";

// Padding is set per variant, not in base: Tailwind orders utilities by property, not
// by their order in the class string, so a variant couldn't override base padding.
const base =
  "inline-flex items-center justify-center gap-2 rounded-xl text-label transition " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand " +
  "disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]";

export const btn = {
  base,
  // Hover darkens the brand colour: Dark mode's brand-strong is a light mint meant for
  // text, and white on it would be unreadable.
  // Figma Button: 48px tall = 14px padding + 20px label line, 20px sides.
  primary: `${base} px-5 py-3.5 bg-brand text-on-brand shadow-sm hover:brightness-90`,
  secondary: `${base} px-5 py-3.5 border border-line-strong bg-surface text-ink hover:border-ink/40 hover:bg-surface-2`,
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
      <div className="mx-auto flex h-16 w-full max-w-2xl items-center justify-between px-4">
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
          href="/corrections"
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
