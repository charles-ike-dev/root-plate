import { useEffect, useRef } from "react";

/**
 * Focus for a step-by-step form (the questionnaire): when the step changes, or when it
 * first shows with focus lost (the button that opened it went away), focus moves to the
 * new step's heading and scrolls it into view. So keyboard and screen reader users
 * start on the new question, not on Next below its options.
 *
 * A step that focuses its own field (`autoFocus` on a text answer) keeps that: pass
 * `skip` for it.
 */
export function useFocusOnStep(step: number, skip: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const lost = document.activeElement === document.body || !document.activeElement;
    if (!skip && (!first.current || lost)) heading.current?.focus();
    first.current = false;
  }, [step, skip]);
  return heading;
}
