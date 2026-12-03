import { useEffect, useRef } from "react";

/**
 * Focus for a step-by-step form (the questionnaire): when the step changes, focus moves
 * to the new step's heading, so keyboard and screen reader users start on the new
 * question, not on Next below its options.
 *
 * When the form opens it takes focus only if the person's own action opened it: the
 * button they pressed went away (focus fell back to the page, after they had used it),
 * or it was the flow header's Back (`data-flow-back`), which reopens it on the previous
 * question. A page just loaded, or focus the person has put somewhere, is left alone.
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
    if (!opening || openedByAction()) heading.current?.focus();
  }, [step, skip]);
  return heading;
}

// Whether the person has pressed anything on this page yet (a fresh load: no).
let interacted = false;
if (typeof window !== "undefined") {
  const note = () => (interacted = true);
  window.addEventListener("pointerdown", note, { capture: true, once: true });
  window.addEventListener("keydown", note, { capture: true, once: true });
}

function openedByAction() {
  const active = document.activeElement;
  if (active?.closest("[data-flow-back]")) return true;
  return interacted && (!active || active === document.body);
}
