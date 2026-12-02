"use client";

import { useRef, useState } from "react";
import type { FlowState } from "@/lib/flow";
import { dispatchFlow, resetFlow, showStart, stepBack } from "@/lib/flow-store";

/** How long after the flow header's Back or Close a guest-header tap counts as part of it. */
const GHOST_TAP_MS = 600;

/**
 * The headers' actions inside the flow (see useMealFlow): the flow header's Back and
 * Close, and the guest header's links.
 */
export function useHeaderNav(flow: FlowState, cancel: () => void) {
  // Bumped when Back moves to the previous question, so the questionnaire (which keeps
  // its own question while open) opens again at the flow's question.
  const [questionsKey, setQuestionsKey] = useState(0);
  // When the flow header's Back or Close was last used. The guest header's wordmark and
  // info link appear where those buttons were, so a quick second tap must not count.
  const backAt = useRef(0);

  return {
    /** The flow header's Close: leaves the flow and starts again. */
    close: () => {
      backAt.current = performance.now();
      cancel();
      resetFlow();
    },
    /**
     * The flow header's Back, answers kept: the previous question inside the questions
     * (the questionnaire opens again there, see questionsKey), else the step before.
     * Returns whether it left the step (its buttons then go away).
     */
    back: (): boolean => {
      backAt.current = performance.now();
      if (flow.step === "questions" && flow.questionIndex > 0) {
        dispatchFlow({ type: "progress", answers: flow.answers, index: flow.questionIndex - 1 });
        setQuestionsKey((k) => k + 1);
        return false;
      }
      cancel();
      stepBack();
      return true;
    },
    questionsKey,
    /**
     * A guest-header link inside the flow: the wordmark starts again, the others show
     * the start or one of its sections. A tap right after the flow header's Back or
     * Close is ignored: the guest header appears where those buttons were.
     */
    headerLink: (href: string, from: "wordmark" | "nav") => {
      if (performance.now() - backAt.current < GHOST_TAP_MS) return;
      if (from === "wordmark") {
        cancel();
        return resetFlow();
      }
      const section = href.split("#")[1];
      // Only leaving a step cancels its request or clears its error; on the start
      // itself (say, a photo check running) a section link just scrolls.
      const scrollsOnly = !!section && !!document.getElementById(section);
      if (!scrollsOnly && flow.step !== "start") cancel();
      showStart(section);
    },
  };
}
