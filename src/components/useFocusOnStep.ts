import { useEffect, useRef } from "react";

/**
 * Focus for a step-by-step form (the questionnaire): when the step changes, focus moves
 * to the new step (its text field if it has one, else its heading), so keyboard and
 * screen reader users start on the new question, not on Next below its options.
 *
 * When the form opens it takes focus only if the person's own action just opened it: a
 * button or link they pressed a moment ago (it went away, leaving focus on the page),
 * or the flow header's Back (`data-flow-back`), which reopens it on the previous
 * question. A page just loaded, or focus the person has put somewhere, is left alone.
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
    if (!opening || openedByAction()) (field.current ?? heading.current)?.focus();
  }, [step]);
  return { heading, field };
}

// When the person last pressed a button or link (a click, by mouse or by Enter/Space).
let pressedAt = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    (e) => {
      if ((e.target as Element | null)?.closest?.("button, a")) pressedAt = performance.now();
    },
    { capture: true },
  );
}

function openedByAction() {
  const active = document.activeElement;
  if (active?.closest("[data-flow-back]")) return true;
  const lost = !active || active === document.body;
  return lost && performance.now() - pressedAt < 1500;
}
