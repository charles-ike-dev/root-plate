import { useEffect, useRef } from "react";

/**
 * Focus for a step-by-step form (the questionnaire): when the step changes, focus moves
 * to the new step (its text field if it has one, else its heading), so keyboard and
 * screen reader users start on the new question, not on Next below its options.
 *
 * When the form opens, its heading takes focus (never a field: a phone would open its
 * keyboard unasked), and only right after the person's own action: a button or link
 * they pressed, or the browser's Back or Forward, a moment ago, with focus then on the
 * page (what they pressed went away) or on the flow header's Back (`data-flow-back`),
 * which reopens the form on the previous question. A page just loaded, or focus the
 * person has put somewhere, is left alone.
 *
 * The heading needs a scroll margin so the sticky header doesn't hide it.
 */
export function useFocusOnStep(step: number) {
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // The step last handled: null until the first run. (StrictMode runs effects twice on
  // mount; the second run sees the same step and leaves focus alone.)
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (handled.current === step) return;
    const opening = handled.current === null;
    handled.current = step;
    if (!opening) (field.current ?? heading.current)?.focus();
    else if (openedByAction()) heading.current?.focus();
  }, [step]);
  return { heading, field };
}

// When the person last pressed a button or link (by mouse, Enter or Space) or went
// Back or Forward in the browser.
let actedAt = -Infinity;
if (typeof window !== "undefined") {
  const note = () => (actedAt = performance.now());
  window.addEventListener(
    "click",
    (e) => (e.target as Element | null)?.closest?.("button, a") && note(),
    { capture: true },
  );
  window.addEventListener("popstate", note);
}

function openedByAction() {
  if (performance.now() - actedAt > 1500) return false;
  const active = document.activeElement;
  return !active || active === document.body || !!active.closest("[data-flow-back]");
}
