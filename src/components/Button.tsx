import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./icons";

/**
 * The Figma Foundations buttons: Primary, Secondary, Ghost, Soft, and the Small size
 * (Primary Small and Secondary Small in Figma; any variant works small).
 * States follow the "States (reference)" board: hover and pressed darken the fill,
 * focus adds a 2px brand ring, disabled is 40% opacity, loading shows a spinner.
 * Renders a Next.js link when given `href`.
 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "soft";
export type ButtonSize = "default" | "small";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl transition select-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand " +
  "disabled:cursor-not-allowed disabled:opacity-40 " +
  // Loading is disabled too, but keeps full colour with a spinner, as in Figma.
  "aria-busy:cursor-progress disabled:aria-busy:opacity-100 " +
  "active:scale-[0.98] disabled:active:scale-100";

// Padding, type and icon size per size. Default is 48px tall (14 + 20 + 14), small 40px.
const sizes: Record<ButtonSize, string> = {
  default: "py-3.5 text-label [&_.icon]:size-5 [&_svg]:size-5",
  small: "px-4 py-2.5 text-small-b [&_.icon]:size-4 [&_svg]:size-4",
};

// Side padding is per variant (Ghost is narrower), so it isn't in `sizes` for default.
const variants: Record<ButtonVariant, { classes: string; pad: string }> = {
  // Pressed (0.88) is lighter than hover (0.82) on purpose: that's how the Figma states
  // board draws it.
  // Hover and pressed darken the fill with a filter, not brand-strong: in Dark mode
  // brand-strong is a light mint meant for text, and white on it would be unreadable.
  primary: {
    classes:
      "bg-brand-fill text-on-brand shadow-sm hover:brightness-[0.82] active:brightness-[0.88] disabled:hover:brightness-100",
    pad: "px-5",
  },
  secondary: {
    classes:
      "border border-line-strong bg-surface text-ink hover:bg-surface-2 active:bg-surface-2 disabled:hover:bg-surface",
    pad: "px-5",
  },
  ghost: {
    classes: "text-muted hover:bg-surface-2 hover:text-ink disabled:hover:bg-transparent",
    pad: "px-3",
  },
  soft: {
    classes:
      "bg-brand-soft text-brand-strong hover:brightness-95 active:brightness-90 disabled:hover:brightness-100",
    pad: "px-5",
  },
};

/** The class string for a button look, for the rare element that can't be a Button. */
export function buttonClasses({
  variant = "primary",
  size = "default",
  className = "",
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  const v = variants[variant];
  return [base, v.classes, size === "default" ? v.pad : "", sizes[size], className]
    .filter(Boolean)
    .join(" ");
}

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon before the label. Sized by the button (20px, or 16px when small). */
  icon?: ReactNode;
  /** Icon after the label. */
  iconEnd?: ReactNode;
  /** Shows a spinner in place of the icon, disables the button and announces it as busy. */
  loading?: boolean;
  /** Label to show while loading, for example "Analysing…". Defaults to the normal label. */
  loadingLabel?: ReactNode;
  className?: string;
  children?: ReactNode;
};

type AsButton = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof CommonProps> & { href?: undefined };
type AsLink = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof CommonProps> & { href: string };

export type ButtonProps = AsButton | AsLink;

export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "default",
    icon,
    iconEnd,
    loading = false,
    loadingLabel,
    className,
    children,
    ...rest
  } = props;
  const classes = buttonClasses({ variant, size, className });
  const content = (
    <>
      {loading ? <Spinner /> : icon}
      {loading && loadingLabel !== undefined ? loadingLabel : children}
      {!loading && iconEnd}
    </>
  );

  // A loading link renders as a disabled button, so neither a click nor Enter can follow it.
  if (rest.href !== undefined && !loading) {
    const { href, ...anchor } = rest as Omit<AsLink, keyof CommonProps>;
    return (
      <Link href={href} className={classes} {...anchor}>
        {content}
      </Link>
    );
  }

  const {
    type = "button",
    disabled,
    ...button
  } = rest as Omit<AsButton, keyof CommonProps> & {
    href?: string;
  };
  delete button.href; // a loading link becomes a button without its href
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...button}
    >
      {content}
    </button>
  );
}
