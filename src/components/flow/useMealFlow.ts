"use client";

import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, GENERIC_ERROR, analyzeMeal, describePhoto, isAbort } from "@/lib/api-client";
import {
  connectHistory,
  dispatchFlow,
  photoFile,
  resetFlow,
  showStart,
  stepBack,
  startQuestions as startNewQuestions,
  startWithPhoto,
  syncOnMount,
  useFlowSnapshot,
} from "@/lib/flow-store";
import { photoForUpload } from "@/lib/resize-image";
import { dishCorrection } from "@/lib/flow";
import { buildDescription, type Answers } from "@/lib/questions";
import { NOT_FOOD, PHOTO_LOST } from "./messages";
import { sendFixes } from "./send-fixes";
import type { NameFix } from "@/lib/schema";

/** How long after the header's Back a tap on the wordmark counts as part of it. */
const GHOST_TAP_MS = 600;

/**
 * The analysis flow for the page: its state (see lib/flow-store.ts) plus the requests
 * that move it on. Busy and error messages are not kept across a refresh. Back or
 * Forward cancels a request in progress.
 */
export function useMealFlow() {
  const { flow, photo } = useFlowSnapshot();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  // Bumped when the header's Back moves to the previous question, so the questionnaire
  // (which keeps its own question while open) opens again at the flow's question.
  const [questionsKey, setQuestionsKey] = useState(0);
  // When the flow header's Back last left a step. Its button sits where the guest
  // header's wordmark appears next, so a quick second tap must not start again.
  const backAt = useRef(0);
  // Bumped by anything that leaves the current flow, so a photo still being resized
  // doesn't replace a flow started in the meantime.
  const pick = useRef(0);

  /** Stops the request in progress (and a photo being resized), and clears the error. */
  const cancel = useCallback(() => {
    pick.current++;
    request.current?.abort();
    request.current = null;
    setBusy(null);
    setError(null);
  }, []);

  // Before the paint: the step for the URL when the flow is back on screen. The store's
  // subscription only comes back in a passive effect, so a changed step is rendered
  // here (a layout-effect update renders before the paint, reading the new snapshot).
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    if (syncOnMount()) rerender();
  }, []);

  useEffect(() => {
    const disconnect = connectHistory(
      // Back or Forward: the request and any error belong to the step being left.
      cancel,
      (step) => {
        // An analysis waiting for the photo would go ahead without it: stop it first.
        cancel();
        setError(step === "confirm" ? PHOTO_LOST.confirm : PHOTO_LOST.other);
      },
    );
    // Leaving the page stops its request, so it can't move the flow on in the background.
    return () => {
      disconnect();
      cancel();
    };
  }, [cancel]);

  /** Runs a request, cancelling any other. Only the latest request shows busy or errors. */
  async function run(label: string, work: (signal: AbortSignal) => Promise<(() => void) | void>) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(label);
    setError(null);
    try {
      const commit = await work(controller.signal);
      if (request.current !== controller) return;
      // Clear busy first: the flow store renders the next step at once, and with busy
      // still set it would flash the analysing card over it.
      request.current = null;
      flushSync(() => setBusy(null));
      try {
        commit?.();
      } catch (e) {
        // An answer the flow can't use (say, a proxy's reply) must not fail silently.
        console.error(e);
        setError(GENERIC_ERROR);
      }
    } catch (e) {
      if (!isAbort(e) && request.current === controller) {
        // Only the app's own messages: a browser's ("Failed to fetch") means nothing.
        setError(e instanceof ApiError ? e.message : GENERIC_ERROR);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    const token = ++pick.current;
    setError(null);
    const ready = await photoForUpload(file);
    // A photo still being resized when the person moved on doesn't replace their flow.
    if (token !== pick.current) return;
    if (typeof ready === "string") return setError(ready);
    const small = ready;
    startWithPhoto(small);
    await run("Looking at your photo…", async (signal) => {
      const detection = await describePhoto(small, signal);
      return () => {
        dispatchFlow({ type: "detected", detection });
        if (!detection.isFood) setError(NOT_FOOD);
      };
    });
  }

  /**
   * Analyses a description. With `nameFixes` (corrected names on the results) they are
   * sent for review first; `dishFix` is a dish the person named after rejecting the
   * photo check, sent for review without a note.
   */
  function analyze(
    text: string,
    { nameFixes, dishFix }: { nameFixes?: NameFix[]; dishFix?: NameFix } = {},
  ) {
    return run(nameFixes ? "Re-analyzing…" : "Analyzing your meal…", async (signal) => {
      const note = nameFixes?.length ? await sendFixes(nameFixes, text) : null;
      // Recorded like the other fixes, so a retry or a second try doesn't send it again.
      if (dishFix) await sendFixes([dishFix], text);
      try {
        const image = await photoFile();
        const analysis = await analyzeMeal({ text, image, nameFixes }, signal);
        return () => dispatchFlow({ type: "analysed", analysis, description: text, note });
      } catch (e) {
        // The note describes the result on screen, which this failed try didn't change.
        if (!isAbort(e)) dispatchFlow({ type: "clear-note" });
        throw e;
      }
    });
  }

  function analyzeFromAnswers() {
    // Built now from the answers on screen, which Back and Forward may have changed.
    return analyze(buildDescription(flow.answers), { dishFix: dishCorrection(flow) });
  }

  return {
    flow,
    photo,
    busy,
    error,
    dismissError: () => setError(null),
    pickImage,
    confirm: () => flow.detection && analyze(flow.detection.description),
    correct: (fixes: NameFix[]) => analyze(flow.description, { nameFixes: fixes }),
    analyzeFromAnswers,
    startQuestions: () => {
      cancel();
      startNewQuestions();
    },
    // An error belongs to its step, so moving on clears it.
    openQuestions: (at?: number) => {
      setError(null);
      dispatchFlow({ type: "open-questions", at });
    },
    progress: (answers: Answers, index: number) =>
      dispatchFlow({ type: "progress", answers, index }),
    answered: (answers: Answers) => {
      setError(null);
      dispatchFlow({ type: "answered", answers });
    },
    reset: () => {
      cancel();
      resetFlow();
    },
    /**
     * The flow header's Back, answers kept: the previous question inside the questions
     * (the questionnaire opens again there, see questionsKey), else the step before.
     */
    /** The wordmark: starts again, unless it is a double tap on the header's Back. */
    startAgain: () => {
      if (performance.now() - backAt.current < GHOST_TAP_MS) return;
      cancel();
      resetFlow();
    },
    back: () => {
      backAt.current = performance.now();
      if (flow.step === "questions" && flow.questionIndex > 0) {
        dispatchFlow({ type: "progress", answers: flow.answers, index: flow.questionIndex - 1 });
        setQuestionsKey((k) => k + 1);
        return;
      }
      cancel();
      stepBack();
    },
    questionsKey,
    showStart: (section?: string) => {
      // Only leaving a step cancels its request or clears its error; on the start
      // itself (say, a photo check running) a section link just scrolls.
      const scrollsOnly = !!section && !!document.getElementById(section);
      if (!scrollsOnly && flow.step !== "start") cancel();
      showStart(section);
    },
  };
}
