/**
 * The Rootplate wordmark: "Rootplate" set in the app font, with two drawn
 * letters. The R is the Root R mark (stem growing roots, saffron leaf) and the
 * P's bowl is a round plate. Both glyphs share the font's baseline and cap
 * height, so the mark scales with font-size: set it on the parent.
 */

// Glyph drawings share one coordinate system: cap top y=11, baseline y=44,
// so a 33-unit cap height equals the font's cap height (0.7em). The viewBox
// runs from y=6 to y=62 to leave room for the leaf above and roots below.
const glyph = "inline-block h-[1.19em] translate-y-[0.383em]";

function RootR() {
  return (
    <svg viewBox="7 6 46 56" className={`${glyph} w-[0.98em]`} aria-hidden="true">
      <g stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M20 44V11H32A9.5 9.5 0 0 1 32 30H20" />
        <path d="M31 30L43 44" />
      </g>
      <path d="M39.5 20.5C39.5 14 44 10 51.5 9.5C51.5 16.5 47 20.5 39.5 20.5Z" fill="#f2b134" />
      <path d="M42 18L48 12.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeOpacity=".35" />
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

function PlateP() {
  return (
    <svg viewBox="13 6 35 56" className={`${glyph} w-[0.745em]`} aria-hidden="true">
      <path d="M20 44V11" stroke="currentColor" strokeWidth="7" strokeLinecap="round" fill="none" />
      {/* The bowl is a plate seen from above: a rim, a wide well, and the well's inner edge. */}
      <circle cx="30.5" cy="23.5" r="11.5" stroke="currentColor" strokeWidth="5" fill="none" />
      <circle cx="30.5" cy="23.5" r="5.5" stroke="currentColor" strokeWidth="1.6" strokeOpacity=".5" fill="none" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Rootplate"
      className={`inline-flex items-baseline font-extrabold leading-none tracking-tight ${className}`}
    >
      <RootR />
      <span aria-hidden="true">oot</span>
      <PlateP />
      <span aria-hidden="true">late</span>
    </span>
  );
}
