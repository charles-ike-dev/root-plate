import type { CSSProperties } from "react";

/**
 * The icon set from Figma Foundations ("icon/*", 23 icons on a 24px grid).
 * The SVGs in public/icons/ are the Figma exports, unchanged. Each icon draws its
 * file as a CSS mask filled with currentColor, so it takes the text colour and
 * flips with dark mode. See the `.icon` rule in globals.css.
 *
 * Icons are decorative (hidden from screen readers) unless given a `label`.
 */
export const ICON_NAMES = [
  "leaf",
  "camera",
  "upload",
  "list",
  "arrow-right",
  "arrow-left",
  "check",
  "x",
  "plus",
  "minus",
  "pencil",
  "alert",
  "info",
  "refresh",
  "trash",
  "book",
  "flame",
  "heart",
  "link",
  "sparkle",
  "search",
  "utensils",
  "mail",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export type IconProps = {
  /** Size and colour classes. Defaults to 20px (size-5). */
  className?: string;
  /** Gives the icon a meaning for screen readers. Without it, the icon is decorative. */
  label?: string;
};

export function Icon({ name, className = "", label }: IconProps & { name: IconName }) {
  // A mask span has no content of its own, so it always needs a size: keep the 20px
  // default unless the caller set one.
  const sized = /(^|\s)(size|w|h)-/.test(className);
  return (
    <span
      className={`icon ${sized ? "" : "size-5 "}${className}`.trim()}
      style={{ "--icon": `url(/icons/${name}.svg)` } as CSSProperties}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    />
  );
}

const named = (name: IconName) => {
  const C = (p: IconProps) => <Icon name={name} {...p} />;
  C.displayName = `Icon(${name})`;
  return C;
};

export const LeafIcon = named("leaf");
export const CameraIcon = named("camera");
export const UploadIcon = named("upload");
export const ListIcon = named("list");
export const ArrowRightIcon = named("arrow-right");
export const ArrowLeftIcon = named("arrow-left");
export const CheckIcon = named("check");
export const XIcon = named("x");
export const PlusIcon = named("plus");
export const MinusIcon = named("minus");
export const PencilIcon = named("pencil");
export const AlertIcon = named("alert");
export const InfoIcon = named("info");
export const RefreshIcon = named("refresh");
export const TrashIcon = named("trash");
export const BookIcon = named("book");
export const FlameIcon = named("flame");
export const HeartIcon = named("heart");
export const LinkIcon = named("link");
export const SparkleIcon = named("sparkle");
export const SearchIcon = named("search");
export const UtensilsIcon = named("utensils");
export const MailIcon = named("mail");

/**
 * A status icon: a tick, cross, alert or info sign inside a filled circle, in the
 * good, bad, warn or info colour (the owner asked for circles, not rounded squares).
 * - sm (20px) and md (24px): inline, for lists and banners.
 * - lg (80px): the result badge from the Figma payment screens, a 52px disc with a
 *   26px icon inside a soft halo.
 * Tick and cross are drawn in the surface colour on a disc filled with the tone, which
 * reads in Light and Dark. The Figma alert and info icons already have their own
 * circle, so they fill a soft disc in the tone colour instead of sitting in a second ring.
 */
export type StatusTone = "good" | "bad" | "warn" | "info";
export type StatusKind = "check" | "x" | "alert" | "info";

const toneClasses: Record<StatusTone, { disc: string; halo: string; text: string }> = {
  good: { disc: "bg-good", halo: "bg-good-soft", text: "text-good" },
  bad: { disc: "bg-bad", halo: "bg-bad-soft", text: "text-bad" },
  warn: { disc: "bg-warn", halo: "bg-warn-soft", text: "text-warn" },
  info: { disc: "bg-info", halo: "bg-info-soft", text: "text-info" },
};

const sizeClasses = {
  sm: { disc: "size-5", icon: "size-3.5" },
  md: { disc: "size-6", icon: "size-4" },
  lg: { disc: "size-13", icon: "size-6.5" },
} as const;

export function StatusIcon({
  kind,
  tone,
  size = "md",
  label,
  className = "",
}: {
  kind: StatusKind;
  tone: StatusTone;
  size?: keyof typeof sizeClasses;
  /** What the status means, for screen readers. Omit only when nearby text says it. */
  label?: string;
  className?: string;
}) {
  const t = toneClasses[tone];
  const s = sizeClasses[size];
  const circled = kind === "alert" || kind === "info";
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  const disc = (
    <span
      // print-color-adjust: keep the disc colour when printing, or a white tick prints on white.
      className={`inline-flex ${s.disc} shrink-0 items-center justify-center rounded-full [print-color-adjust:exact] ${
        circled ? `${t.halo} ${t.text}` : `${t.disc} text-surface`
      } ${size === "lg" ? "" : className}`}
      {...(size === "lg" ? {} : a11y)}
    >
      <Icon name={kind} className={circled ? s.disc : s.icon} />
    </span>
  );
  if (size !== "lg") return disc;
  return (
    <span
      className={`inline-flex size-20 shrink-0 items-center justify-center rounded-full [print-color-adjust:exact] ${t.halo} ${className}`}
      {...a11y}
    >
      {disc}
    </span>
  );
}

export function Spinner({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`animate-spin ${className}`} aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        opacity="0.25"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
