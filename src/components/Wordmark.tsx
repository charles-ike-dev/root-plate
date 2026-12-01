/**
 * The Rootplate wordmark: "Rootplate" set in the app font, with six drawn
 * letters that each carry a meaning:
 *   R  a stem growing roots, with a saffron leaf
 *   o  (the second one) a tomato
 *   t  (in Root) a fork
 *   P  a plate seen from above
 *   l  a knife
 *   t  (in plate) a sprout whose leaves form the crossbar
 * The first o, a and e stay typed so the word still reads at a glance.
 * The quiet variant draws only the R and the P. Everything scales with font-size: set it on the parent. Letters take the
 * current text colour; the cutlery uses the page's ink colour so it flips
 * correctly in dark mode.
 */

// Glyph drawings share one coordinate system with the font: baseline y=44,
// cap top y=11 (33 units = 0.7em, so 1em = 47.14 units), x-height top y≈20.5,
// t top y≈15, l top y≈10. The viewBox runs from y=6 to y=62 to leave room for
// the leaf above the R and the roots below it.
const glyph = "inline-block h-[1.19em] translate-y-[0.383em]";
// Fallbacks keep the colours where the app's stylesheet isn't loaded (icons, emails).
const SAFFRON = "var(--saffron, #f2b134)";
const TOMATO = "var(--tomato, #e2553a)";
const INK = "var(--ink)";

function RootR() {
  return (
    <svg viewBox="7 6 46 56" className={`${glyph} w-[0.98em]`} aria-hidden="true">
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
      <path d="M39.5 20.5C39.5 14 44 10 51.5 9.5C51.5 16.5 47 20.5 39.5 20.5Z" fill={SAFFRON} />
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

function TomatoO() {
  return (
    <svg viewBox="0 6 30 56" className={`${glyph} w-[0.636em]`} aria-hidden="true">
      <circle cx="15" cy="32.5" r="12.5" fill={TOMATO} />
      {/* stalk and sepals */}
      <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M15 21V16.5" />
        <path d="M15 21.5L10.5 19M15 21.5L19.5 19" />
      </g>
      {/* highlight: a white shine on the tomato in both modes (part of the drawing, not a token) */}
      <circle cx="10.5" cy="28" r="2" fill="white" fillOpacity=".55" />
    </svg>
  );
}

function ForkT() {
  return (
    <svg viewBox="0 6 22 56" className={`${glyph} w-[0.467em]`} aria-hidden="true">
      <g stroke={INK} strokeLinecap="round" fill="none">
        {/* four tines rise above the crossbar */}
        <path d="M4.3 12.5V20.5M8.1 11V20.5M11.9 11V20.5M15.7 12.5V20.5" strokeWidth="2.6" />
        {/* the t's crossbar is the base of the tines */}
        <path d="M3 22H17" strokeWidth="5.5" />
        {/* stem with the curved foot of the font's t */}
        <path d="M10 24V35Q10 40.5 15.5 40.5" strokeWidth="7" />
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
      <circle
        cx="30.5"
        cy="23.5"
        r="5.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity=".5"
        fill="none"
      />
    </svg>
  );
}

function KnifeL() {
  return (
    <svg viewBox="0 6 12 56" className={`${glyph} w-[0.255em]`} aria-hidden="true">
      {/* blade, with the edge on the left */}
      <path d="M2 30V16C2 11 4 8.5 6.5 8.5C9 8.5 10 12 10 16V30Z" fill={INK} />
      {/* handle */}
      <path d="M6 31V40.5" stroke={INK} strokeWidth="5.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function SproutT() {
  return (
    <svg viewBox="0 6 26 56" className={`${glyph} w-[0.55em]`} aria-hidden="true">
      <path
        d="M13 17.5V40.5"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      {/* two leaves stand in for the crossbar */}
      <path d="M12 24.5C8 26.5 3.5 25.5 1.5 21.5C5.5 19 10 20 12 24.5Z" fill={SAFFRON} />
      <path d="M14 24.5C18 26.5 22.5 25.5 24.5 21.5C20.5 19 16 20 14 24.5Z" fill={SAFFRON} />
    </svg>
  );
}

/**
 * `expressive` draws six letters and uses all the accent colours: for the
 * start screen, marketing and anywhere the mark is shown large.
 * `quiet` draws only the R and the P in one colour (plus the saffron leaf):
 * for the header and other small placements, where it stays legible.
 */
export function Wordmark({
  variant = "expressive",
  className = "",
}: {
  variant?: "expressive" | "quiet";
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label="Rootplate"
      className={`inline-flex items-baseline font-extrabold leading-none tracking-tight ${className}`}
    >
      <RootR />
      {variant === "quiet" ? (
        <>
          <span aria-hidden="true">oot</span>
          <PlateP />
          <span aria-hidden="true">late</span>
        </>
      ) : (
        <>
          <span aria-hidden="true">o</span>
          <TomatoO />
          <ForkT />
          <PlateP />
          <KnifeL />
          <span aria-hidden="true">a</span>
          <SproutT />
          <span aria-hidden="true">e</span>
        </>
      )}
    </span>
  );
}
