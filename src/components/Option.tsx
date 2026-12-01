"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon } from "./icons";

/** One option row: its value, label, and optional second line and trailing value. */
export type OptionItem = {
  value: string;
  label?: ReactNode;
  /** Optional second line under the label. */
  description?: ReactNode;
  /** Optional value at the end of the row, such as a price. */
  trailing?: ReactNode;
};

/**
 * Option rows from Figma Foundations (Option/Default, Option/Selected), as a group:
 * - type "single": a radio group. One tab stop; arrow keys move and select.
 * - type "multi": a checkbox group. Every option is a tab stop; arrow keys move focus,
 *   Space toggles.
 * The tick sits in a circle for single choice, and in a rounded square for multiple
 * choice, as the Figma question screens draw it.
 * The group only reports clicks (`onSelect(value)`); the parent decides what selecting
 * means, for example that "None" clears the other choices.
 */
export function OptionGroup({
  type,
  options,
  selected,
  onSelect,
  className = "grid grid-cols-2 gap-3 sm:grid-cols-3",
  deselectable = false,
  ...aria
}: {
  type: "single" | "multi";
  options: (OptionItem | string)[];
  selected: readonly string[];
  onSelect: (value: string) => void;
  className?: string;
  /**
   * Single choice only: let the chosen option be unchosen again. For optional answers
   * with a free-text alternative, such as a portion size or an exact amount.
   */
  deselectable?: boolean;
  /** For a hint such as "Select all that apply." */
  "aria-describedby"?: string;
} & ({ "aria-label": string } | { "aria-labelledby": string })) {
  const items = options.map((o) => (typeof o === "string" ? { value: o } : o));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const single = type === "single";
  // Radio group: the selected option (or the first) is the one tab stop.
  const tabStop = Math.max(
    0,
    items.findIndex((o) => selected.includes(o.value)),
  );

  // A radio can't be unchecked: choosing the selected option again does nothing,
  // unless the group is deselectable.
  function choose(value: string) {
    if (single && !deselectable && selected.includes(value)) return;
    onSelect(value);
  }

  /** Up and Down go to the option visually above or below in the grid; else wrap by one. */
  function verticalNeighbour(i: number, dir: 1 | -1): number {
    const here = refs.current[i]?.getBoundingClientRect();
    if (!here) return i;
    let best = -1;
    let bestScore = Infinity;
    refs.current.forEach((el, j) => {
      const r = el?.getBoundingClientRect();
      if (!r || j === i) return;
      const dy = (r.top - here.top) * dir;
      if (dy <= 1) return;
      const score = dy * 1000 + Math.abs(r.left - here.left);
      if (score < bestScore) [best, bestScore] = [j, score];
    });
    return best >= 0 ? best : (i + dir + items.length) % items.length;
  }

  function onKeyDown(e: KeyboardEvent, i: number) {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // leave browser shortcuts alone
    // Checkboxes toggle with Space only, as in the ARIA pattern; Enter does nothing.
    if (!single && e.key === "Enter") {
      e.preventDefault();
      return;
    }
    let next: number;
    if (e.key === "ArrowRight") next = (i + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + items.length) % items.length;
    else if (e.key === "ArrowDown") next = verticalNeighbour(i, 1);
    else if (e.key === "ArrowUp") next = verticalNeighbour(i, -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
    // In a radio group, moving with the arrows also selects (never unselects).
    if (single && !selected.includes(items[next].value)) onSelect(items[next].value);
  }

  return (
    <div role={single ? "radiogroup" : "group"} className={className} {...aria}>
      {items.map((o, i) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role={single ? "radio" : "checkbox"}
            aria-checked={on}
            tabIndex={single ? (i === tabStop ? 0 : -1) : 0}
            onClick={() => choose(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`flex items-center gap-2.5 rounded-[14px] border p-3.5 text-left text-body-m transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              on
                ? "border-brand bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand"
                : "border-line-strong bg-surface text-ink hover:bg-surface-2"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex size-5 shrink-0 items-center justify-center ${
                single ? "rounded-full" : "rounded-md"
              } ${on ? "bg-brand text-on-brand" : "border-[1.5px] border-line-strong bg-surface"}`}
            >
              {on && <CheckIcon className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block">{o.label ?? o.value}</span>
              {o.description != null && (
                <span className={`block text-small ${on ? "text-brand-strong" : "text-muted"}`}>
                  {o.description}
                </span>
              )}
            </span>
            {o.trailing != null && <span className="shrink-0 text-small-b">{o.trailing}</span>}
          </button>
        );
      })}
    </div>
  );
}
