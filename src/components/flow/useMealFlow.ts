"use client";

import { useEffect, useRef, useState } from "react";
import {
  GENERIC_ERROR,
  analyzeMeal,
  describePhoto,
  isAbort,
  sendCorrections,
} from "@/lib/api-client";
import { correctionNoteFor, fixKey } from "@/lib/flow";
import {
  connectHistory,
  dispatchFlow,
  photoFile,
  resetFlow,
  startWithPhoto,
  useFlowSnapshot,
} from "@/lib/flow-store";
import { PHOTO_ERRORS, photoProblem } from "@/lib/photo-rules";
import { resizeImage } from "@/lib/resize-image";
import { buildDescription, type Answers } from "@/lib/questions";
import type { NameFix } from "@/lib/schema";

export const NOT_FOOD =
  "We couldn't find any food in that photo. Try another one or answer our questions.";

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

  const cancel = () => {
    request.current?.abort();
    request.current = null;
    setBusy(null);
  };

  useEffect(
    () =>
      connectHistory(() => {
        request.current?.abort();
        request.current = null;
        setBusy(null);
      }),
    [],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [flow.step]);

  /** Runs a request, cancelling any other. Only the latest request shows busy or errors. */
  async function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(label);
    setError(null);
    try {
      await work(controller.signal);
    } catch (e) {
      if (!isAbort(e) && request.current === controller) {
        setError(e instanceof Error ? e.message : GENERIC_ERROR);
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
    setError(null);
    // Resize first: it also converts readable images of other types (HEIC, AVIF, a GIF's
    // first frame) to JPEG. Then check, so a photo that can't be used is never uploaded.
    let small: File;
    try {
      small = await resizeImage(file);
    } catch {
      setError(photoProblem({ type: file.type, size: 0 }) ?? PHOTO_ERRORS.unreadable);
      return;
    }
    const problem = photoProblem(small);
    if (problem) return setError(problem);
    startWithPhoto(small);
    await run("Looking at your photo…", async (signal) => {
      const detection = await describePhoto(small, signal);
      dispatchFlow({ type: "detected", detection });
      if (!detection.isFood) setError(NOT_FOOD);
    });
  }

  /** Sends fixes for review (best effort) and records which the server saved. */
  async function sendFixes(fixes: NameFix[], context: string, signal: AbortSignal) {
    let { savedFixes: saved, sameFixes: same } = flow;
    // Fixes saved in an earlier try (say the analysis failed) aren't sent twice.
    const unsaved = fixes.filter((f) => !saved.includes(fixKey(f)) && !same.includes(fixKey(f)));
    if (unsaved.length) {
      try {
        const r = await sendCorrections({ fixes: unsaved, context }, signal);
        const results =
          r.results ?? unsaved.map(() => (r.saved > 0 && !r.refused ? "saved" : "refused"));
        const keys = (kind: string) => unsaved.filter((_, i) => results[i] === kind).map(fixKey);
        saved = [...saved, ...keys("saved")];
        // The same name twice: nothing to save or resend, and nothing to thank for.
        same = [...same, ...keys("same")];
        dispatchFlow({ type: "fixes-sent", saved: keys("saved"), same: keys("same") });
      } catch (err) {
        // A failed save must not block the analysis, which passes the names directly.
        if (isAbort(err)) throw err;
        console.warn("The correction was not saved for other users:", err);
      }
    }
    return correctionNoteFor(fixes, saved, same);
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
      const note = nameFixes?.length ? await sendFixes(nameFixes, text, signal) : null;
      if (dishFix) {
        await sendCorrections({ fixes: [dishFix], context: text }, signal).catch((e) => {
          if (isAbort(e)) throw e;
        });
      }
      try {
        const image = await photoFile();
        const analysis = await analyzeMeal({ text, image, nameFixes }, signal);
        dispatchFlow({ type: "analysed", analysis, description: text, note });
      } catch (e) {
        // The note describes the result on screen, which this failed try didn't change.
        if (!isAbort(e)) dispatchFlow({ type: "clear-note" });
        throw e;
      }
    });
  }

  function analyzeFromAnswers() {
    // Built now from the answers on screen, which Back and Forward may have changed.
    const text = buildDescription(flow.answers);
    // The person rejected the photo detection and named the dish: remember it.
    const dish = flow.answers.dish?.other.trim();
    const original = flow.detection?.isFood
      ? flow.detection.foods.map((f) => f.name).join(" + ")
      : "";
    const dishFix =
      dish && original && original.toLowerCase() !== dish.toLowerCase()
        ? { original, corrected: dish }
        : undefined;
    return analyze(text, { dishFix });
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
      setError(null);
      dispatchFlow({ type: "start-questions" });
    },
    openQuestions: (at?: number) => dispatchFlow({ type: "open-questions", at }),
    progress: (answers: Answers, index: number) =>
      dispatchFlow({ type: "progress", answers, index }),
    answered: (answers: Answers) => dispatchFlow({ type: "answered", answers }),
    reset: () => {
      cancel();
      setError(null);
      resetFlow();
    },
  };
}
