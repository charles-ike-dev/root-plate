import { useEffect, useRef } from "react";

/**
 * Focus for a step-by-step form (the questionnaire): when the step changes, focus moves
 * to the new step's heading, so keyboard and screen reader users start on the new
 * question, not on Next below its options. It does the same when the form opens with
 * focus lost (the button that opened it went away) or on the flow header (its Back
 * reopens the form on the previous question), as if the step had changed.
 *
 * A step that focuses its own field (`autoFocus` on a text answer) keeps that: pass
 * `skip` for it. The heading needs a scroll margin so the sticky header doesn't hide it.
 */
export function useFocusOnStep(step: number, skip: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The step last handled: null until the first run. (StrictMode runs effects twice on
  // mount; the second run sees the same step and leaves focus alone.)
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (handled.current === step) return;
    const opening = handled.current === null;
    handled.current = step;
    if (skip) return;
    const active = document.activeElement;
    const lost = !active || active === document.body || !!active.closest("header");
    if (!opening || lost) heading.current?.focus();
  }, [step, skip]);
  return heading;
}
