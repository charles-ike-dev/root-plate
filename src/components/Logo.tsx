/**
 * The Food Health mark: a plate between a fork and knife, with a red-to-green
 * health gauge whose needle is a leaf. The same drawing is used for the
 * browser-tab and home-screen icons in src/app (icon.svg, apple-icon.png).
 */
export function Logo({ className = "size-9", title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <rect width="64" height="64" rx="16" fill="#12855b" />
      <g stroke="#f6f5ef" strokeLinecap="round" fill="none">
        <path d="M6.5 13V21.5M9 13V21.5M11.5 13V21.5" strokeWidth="1.8" />
        <path d="M6.5 21C6.5 26 7.5 27.5 9 27.5S11.5 26 11.5 21" strokeWidth="1.8" />
        <path d="M9 27.5V51" strokeWidth="3" />
        <path d="M54.75 33V51" strokeWidth="3" />
      </g>
      <path d="M53 13C56.5 15 57 24 56.5 33H53Z" fill="#f6f5ef" />
      <circle cx="32" cy="32" r="17.5" fill="#f6f5ef" />
      <g fill="none" strokeWidth="3.6">
        <path d="M20.96 37.87A12.5 12.5 0 0 1 23.64 22.71" stroke="#e2553a" />
        <path d="M24.30 22.15A12.5 12.5 0 0 1 39.70 22.15" stroke="#f2b134" />
        <path d="M40.36 22.71A12.5 12.5 0 0 1 43.04 37.87" stroke="#12855b" />
      </g>
      <path d="M29.8 33.4Q32.4 23.6 42.6 26.6Q39.4 35.6 29.8 33.4Z" fill="#12855b" />
      <path d="M32.6 31.8L39.6 28.6" stroke="#f6f5ef" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="31.5" cy="32.6" r="2.4" fill="#0c6b48" />
    </svg>
  );
}
