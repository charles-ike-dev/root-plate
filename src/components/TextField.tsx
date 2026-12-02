"use client";

import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";

/**
 * A labelled text input, from the Figma form fields (sign in, email dialog) and the
 * "Text input" row of the states board: empty, focus (2px brand border), error (bad
 * border and message), disabled. Help and error text are linked to the input with
 * aria-describedby. type="password" adds a Show / Hide toggle inside the field.
 */
export function TextField({
  label,
  help,
  error,
  type = "text",
  id,
  className = "",
  "aria-describedby": extraDescribedBy,
  ...input
}: {
  label: ReactNode;
  /** Hint under the field. */
  help?: ReactNode;
  /** Error message under the field; also marks the input as invalid. */
  error?: ReactNode;
  className?: string;
  /** The input element (React 19 passes ref as a prop; it reaches the input with the rest). */
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "className">) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const [shown, setShown] = useState(false);
  const password = type === "password";
  const describedBy = [error ? errorId : null, help ? helpId : null, extraDescribedBy]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-small-b text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={password && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          // 16px on phones so iOS doesn't zoom in on focus; Figma's 15px from sm up.
          // 54px tall like Figma: 15px padding, 22px line, 1px border; focus and error
          // add a 1px inset ring to make the 2px border without moving the text.
          className={`w-full rounded-xl border bg-surface px-4 py-[15px] text-body text-ink transition outline-none placeholder:text-muted sm:text-body-m ${
            error
              ? "border-bad ring-1 ring-bad ring-inset focus:ring-2"
              : "border-line-strong focus:border-brand focus:ring-1 focus:ring-brand focus:ring-inset"
          } disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-2 disabled:text-muted ${
            password ? "pr-20" : ""
          }`}
          {...input}
        />
        {password && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-controls={inputId}
            aria-label={`${shown ? "Hide" : "Show"} ${typeof label === "string" ? label.toLowerCase() : "password"}`}
            disabled={input.disabled}
            className="absolute inset-y-2 right-2 rounded-lg px-3 text-small-b text-brand-strong transition hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
          >
            {shown ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} className="text-small font-medium text-bad">
          {error}
        </p>
      )}
      {help && (
        <p id={helpId} className="text-caption text-muted">
          {help}
        </p>
      )}
    </div>
  );
}
