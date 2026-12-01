/**
 * The Rootplate mark: a bold R whose stem grows roots, with a saffron leaf at
 * its shoulder. The letter and roots take the current text colour, so set it
 * with a text-* class (text-brand in the header). The same drawing is used for
 * the browser-tab and home-screen icons in src/app (icon.svg, apple-icon.png).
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
      <g
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M20 44V11H32A9.5 9.5 0 0 1 32 30H20" />
        <path d="M31 30L43 44" />
      </g>
      <path
        d="M39.5 20.5C39.5 14 44 10 51.5 9.5C51.5 16.5 47 20.5 39.5 20.5Z"
        fill="var(--saffron, #f2b134)"
      />
      <path
        d="M42 18L48 12.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity=".35"
      />
      <g stroke="currentColor" strokeLinecap="round" fill="none">
        <path d="M20 44C20.5 48.5 19 52.5 20 58" strokeWidth="2.8" />
        <path d="M20 46C16.5 48.5 13 50.5 10 55" strokeWidth="2.2" />
        <path d="M20 49C23.5 51 26.5 53.5 28.5 57.5" strokeWidth="2.2" />
        <path d="M14.5 51C12.5 50.5 10.5 51 8.5 51.5" strokeWidth="1.4" />
        <path d="M24.5 53C26.5 52.5 28.5 53 30.5 53.5" strokeWidth="1.4" />
      </g>
    </svg>
  );
}
