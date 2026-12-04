"use client";

import { useId, useState } from "react";
import { useFocusOnStep } from "./useFocusOnStep";
import { QuestionProgress } from "./QuestionProgress";
import {
  QUESTIONS,
  NONE,
  emptyAnswer,
  hasFoodInfo,
  isAnswered,
  type Answers,
} from "@/lib/questions";
import { ArrowLeftIcon, ArrowRightIcon } from "./icons";
import { OptionGroup } from "./Option";
import { Card } from "./ui";
import { Button } from "./Button";

export function Questionnaire({
  initial,
  initialStep = 0,
  intro,
  onDone,
  onCancel,
  onProgress,
}: {
  initial: Answers;
  initialStep?: number;
  intro?: React.ReactNode;
  onDone: (answers: Answers) => void;
  onCancel: () => void;
  /** Reports the answers and the question on screen, so the page can keep them. */
  onProgress?: (answers: Answers, step: number) => void;
}) {
  const [answers, setAnswersState] = useState<Answers>(initial);
  const [step, setStepState] = useState(initialStep);
  const setAnswers = (next: Answers) => {
    setAnswersState(next);
    onProgress?.(next, step);
  };
  const setStep = (next: number) => {
    setStepState(next);
    onProgress?.(answers, next);
  };
  const [warn, setWarn] = useState<string | null>(null);
  const promptId = useId();
  const hintId = useId();
  const countId = useId();
  const introId = useId();
  // The intro (an apology after a wrong photo check) goes with the first question shown,
  // not every one.
  const introRef = intro && step === initialStep ? introId : null;
  const q = QUESTIONS[step];
  const a = answers[q.id] ?? emptyAnswer();
  const last = step === QUESTIONS.length - 1;
  // The new question's heading takes focus (a text question focuses its own field).
  const { heading: prompt, field } = useFocusOnStep(step);

  const set = (next: Partial<typeof a>) => {
    setWarn(null);
    setAnswers({ ...answers, [q.id]: { ...a, ...next } });
  };

  function toggle(option: string) {
    if (q.kind === "single") {
      // Choosing again keeps it chosen, except where a typed answer can replace it.
      set({ choices: q.allowOther && a.choices[0] === option ? [] : [option] });
      return;
    }
    if (a.choices.includes(option)) {
      set({ choices: a.choices.filter((c) => c !== option) });
    } else if (option === NONE) {
      set({ choices: [NONE], other: "" });
    } else {
      set({ choices: [...a.choices.filter((c) => c !== NONE), option] });
    }
  }

  function next() {
    if (!isAnswered(q, answers[q.id])) {
      setWarn("Pick at least one answer, or choose None.");
      return;
    }
    if (last) {
      if (!hasFoodInfo(answers)) {
        setWarn("Tell us at least the dish name or one ingredient so we can analyse it.");
        return;
      }
      onDone(answers);
    } else {
      setWarn(null);
      setStep(step + 1);
    }
  }

  const skippable = q.optional && !answers[q.id]?.other;

  return (
    <Card className="animate-rise space-y-6">
      {intro && <div id={introId}>{intro}</div>}

      <QuestionProgress
        step={step}
        total={QUESTIONS.length}
        countId={countId}
        onCancel={onCancel}
      />

      <div key={step} className="animate-rise space-y-5">
        <div>
          <h2
            id={promptId}
            ref={prompt}
            tabIndex={-1}
            // Focused on a new question: read with its context (the count, any intro).
            aria-describedby={introRef ? `${introRef} ${countId}` : countId}
            className="scroll-mt-24 rounded-lg text-h2 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            {q.prompt}
          </h2>
          <p id={hintId} className="mt-1 text-small text-muted">
            {q.kind === "multi"
              ? "Select all that apply."
              : q.kind === "single"
                ? "Pick one."
                : q.optional
                  ? "Optional."
                  : null}
          </p>
        </div>

        {q.options && (
          <OptionGroup
            type={q.kind === "single" ? "single" : "multi"}
            options={q.options}
            selected={a.choices}
            onSelect={toggle}
            aria-labelledby={promptId}
            aria-describedby={hintId}
            deselectable={q.kind === "single" && q.allowOther}
          />
        )}

        {(q.kind === "text" || q.allowOther) && (
          <input
            // A text question starts in its field (useFocusOnStep); an "other" box doesn't.
            ref={q.kind === "text" ? field : undefined}
            className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-body placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
            value={a.other}
            maxLength={200}
            placeholder={q.placeholder ?? "Something else? Type it here"}
            onChange={(e) =>
              set({
                other: e.target.value,
                choices: e.target.value ? a.choices.filter((c) => c !== NONE) : a.choices,
              })
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                next();
              }
            }}
            aria-label={q.prompt}
            // Its context, as the heading has it, for when it takes focus.
            aria-describedby={[introRef, countId, hintId].filter(Boolean).join(" ")}
          />
        )}

        {warn && (
          <p role="alert" className="text-small font-medium text-bad">
            {warn}
          </p>
        )}
      </div>

      <div className="flex gap-3 pt-1">
        <Button
          variant="secondary"
          disabled={step === 0}
          onClick={() => {
            setWarn(null);
            setStep(step - 1);
          }}
          icon={<ArrowLeftIcon />}
          aria-label="Previous question"
        />
        <Button onClick={next} iconEnd={<ArrowRightIcon />} className="flex-1">
          {last ? "Review answers" : skippable ? "Skip" : "Next"}
        </Button>
      </div>
    </Card>
  );
}
