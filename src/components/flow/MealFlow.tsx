"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { STEP_TITLES, stepFromPath } from "@/lib/flow";
import { SITE_TITLE, TITLE_SUFFIX } from "@/lib/site";
import { Disclaimer } from "@/components/Disclaimer";
import { ErrorBanner } from "@/components/ui";
import { FlowHeader } from "@/components/shell/FlowHeader";
import { GuestHeader } from "@/components/shell/GuestHeader";
import { QUESTIONS } from "@/lib/questions";
import { AnalysingStep } from "./AnalysingStep";
import { ConfirmStep } from "./ConfirmStep";
import { QuestionsStep } from "./QuestionsStep";
import { ResultStep } from "./ResultStep";
import { ReviewStep } from "./ReviewStep";
import { StartStep } from "./StartStep";
import { useMealFlow } from "./useMealFlow";

const noSubscribe = () => () => {};

/** Moves focus to the new screen once it has rendered (keyboard and screen readers). */
const focusMain = () =>
  requestAnimationFrame(() => {
    const main = document.getElementById("main");
    // Not when the new screen already took focus itself (a question's heading).
    const taken = document.activeElement?.matches("main h2[tabindex='-1']");
    if (!taken) main?.focus({ preventScroll: true });
  });

/** The flow header's title for a step, or null where the standard header shows. */
function flowHeaderTitle(step: string, questionIndex: number | null, analyzing: boolean) {
  if (analyzing) return null;
  if (step === "confirm") return "Confirm your meal";
  if (step === "questions") {
    // null: the question isn't known yet (the saved flow is still loading).
    return questionIndex === null
      ? "Questions"
      : `Question ${questionIndex + 1} of ${QUESTIONS.length}`;
  }
  if (step === "review") return "Review your answers";
  return null;
}

/** The analysis flow: one screen per step (see lib/flow.ts for the steps). */
export function MealFlow() {
  const m = useMealFlow();
  const { step, detection, analysis } = m.flow;
  const preview = m.photo?.url ?? null;
  // A full-screen wait while the meal is analyzed (a re-analysis keeps the result visible).
  const analyzing = !!m.busy && (step === "confirm" || step === "review");
  // Phones and tablets show the flow header on these steps (not while analysing, whose
  // frame has the standard header); desktop keeps the guest header.
  // The server renders the empty flow, so on a step's own URL (say, a refreshed result)
  // the main area waits for the browser's saved flow instead of flashing the start.
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const pathname = usePathname();
  const pathStep = stepFromPath(pathname);
  const waiting = !hydrated && pathStep !== null && pathStep !== "start";
  // While waiting, the URL's step picks the header, so it doesn't swap after loading.
  // (The question number isn't known yet while waiting: just "Questions" until then.)
  const flowTitle = waiting
    ? flowHeaderTitle(pathStep, null, false)
    : flowHeaderTitle(step, m.flow.questionIndex, analyzing);
  const titleStep = waiting ? pathStep : step;

  // Steps change the URL without loading a page, so the tab title follows here. History
  // entries keep the tree of the page first loaded, so Back can make Next.js put that
  // page's title back, sometimes later (streamed metadata): while the flow is on
  // screen, the head is watched and the step's title put back. A layout effect, so on
  // leaving the flow the watch stops before the next page's title goes in.
  useLayoutEffect(() => {
    const title = STEP_TITLES[titleStep];
    const ours = title ? title + TITLE_SUFFIX : SITE_TITLE;
    document.title = ours;
    const watch = new MutationObserver(() => {
      if (document.title !== ours) document.title = ours;
    });
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      // Leaving the flow mustn't keep a step's title, unless the next page set its own.
      if (document.title === ours) document.title = SITE_TITLE;
    };
  }, [titleStep, pathname]);

  return (
    <>
      {flowTitle && (
        <FlowHeader
          title={flowTitle}
          // Focus moves on only when the step changes (Back and Close then go away).
          onBack={() => m.back() && focusMain()}
          onClose={() => m.close() && focusMain()}
          className="lg:hidden"
        />
      )}
      {/* The logo starts again, cancelling a request in progress; a tap right after
          the flow header's Back or Close is ignored (see headerLink). */}
      <GuestHeader className={flowTitle ? "max-lg:hidden" : ""} onFlowLink={m.headerLink} />
      {/* One column: full width with a 16px gutter on phones, 560px from tablets up.
          Wider, two-column desktop screens come with their redesigns (tickets 18–23). */}
      <main
        id="main"
        // Takes focus after the header's Back or Close, whose buttons may go away.
        tabIndex={-1}
        aria-busy={waiting || undefined}
        // Set once React has hydrated the page, so browser tests know it responds.
        data-ready={hydrated || undefined}
        // A flex column with gaps: a hidden child (the disclaimer on desktop) adds no space.
        className="mx-auto flex w-full flex-1 flex-col gap-6 px-4 pt-8 pb-16 outline-none sm:max-w-flow sm:px-0 sm:pt-12"
      >
        {waiting ? (
          <p className="text-center text-small text-muted">Loading your meal…</p>
        ) : (
          <>
            {step === "start" && (
              <StartStep
                busy={m.busy}
                preview={preview}
                error={m.error}
                onPick={m.pickImage}
                onDismissError={m.dismissError}
                onQuestions={m.startQuestions}
              />
            )}

            {analyzing && <AnalysingStep label={m.busy!} preview={preview} />}

            {step === "confirm" && detection && !analyzing && (
              <ConfirmStep
                detection={detection}
                preview={preview}
                onYes={m.confirm}
                onNo={() => m.openQuestions()}
              />
            )}

            {step === "questions" && (
              <QuestionsStep
                key={m.questionsKey}
                answers={m.flow.answers}
                questionIndex={m.flow.questionIndex}
                wrongDetection={!!detection?.isFood}
                preview={preview}
                onProgress={m.progress}
                onDone={m.answered}
                onCancel={m.reset}
              />
            )}

            {step === "review" && !analyzing && (
              <ReviewStep
                answers={m.flow.answers}
                onEdit={m.openQuestions}
                onAnalyze={m.analyzeFromAnswers}
              />
            )}

            {step !== "start" && m.error && (
              <ErrorBanner message={m.error} onClose={m.dismissError} />
            )}

            {step === "result" && analysis && (
              <ResultStep
                analysis={analysis}
                note={m.flow.correctionNote}
                preview={preview}
                busy={!!m.busy}
                onCorrect={m.correct}
                onAgain={m.reset}
              />
            )}

            {/* Inside the content on phones and tablets; the footer shows it on desktop. */}
            {step !== "result" && <Disclaimer className="pt-4 lg:hidden" />}
          </>
        )}
      </main>
    </>
  );
}
