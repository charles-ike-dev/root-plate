"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon } from "./icons";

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
export type OptionItem = {
  value: string;
  label?: ReactNode;
  /** Optional second line under the label. */
  description?: ReactNode;
  /** Optional value at the end of the row, such as a price. */
  trailing?: ReactNode;
};

export function OptionGroup({
  type,
  options,
  selected,
  onSelect,
  className = "grid grid-cols-2 gap-3 sm:grid-cols-3",
  ...labelling
}: {
  type: "single" | "multi";
  options: (OptionItem | string)[];
  selected: readonly string[];
  onSelect: (value: string) => void;
  className?: string;
} & ({ "aria-label": string } | { "aria-labelledby": string })) {
  const items = options.map((o) => (typeof o === "string" ? { value: o } : o));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const single = type === "single";
  // Radio group: the selected option (or the first) is the one tab stop.
  const tabStop = Math.max(
    0,
    items.findIndex((o) => selected.includes(o.value)),
  );

  function onKeyDown(e: KeyboardEvent, i: number) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const jump = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (step === undefined && jump === null) return;
    e.preventDefault();
    const next = jump ?? (i + step! + items.length) % items.length;
    refs.current[next]?.focus();
    // In a radio group, moving with the arrows also selects, unless it's already selected.
    if (single && !selected.includes(items[next].value)) onSelect(items[next].value);
  }

  return (
    <div role={single ? "radiogroup" : "group"} className={className} {...labelling}>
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
            onClick={() => onSelect(o.value)}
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
              {o.description && (
                <span className={`block text-small ${on ? "text-brand-strong" : "text-muted"}`}>
                  {o.description}
                </span>
              )}
            </span>
            {o.trailing && <span className="shrink-0 text-small-b">{o.trailing}</span>}
          </button>
        );
      })}
    </div>
  );
}
