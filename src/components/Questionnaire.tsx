"use client";

import { useEffect, useId, useRef, useState } from "react";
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
  // Moving to another question takes focus to its heading, so keyboard and screen
  // reader users start on the new question (not on Next, below its options).
  const prompt = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const setStep = (next: number) => {
    moved.current = true;
    setStepState(next);
    onProgress?.(answers, next);
  };
  useEffect(() => {
    if (moved.current) prompt.current?.focus({ preventScroll: true });
    moved.current = false;
  }, [step]);
  const [warn, setWarn] = useState<string | null>(null);
  const promptId = useId();
  const hintId = useId();
  const q = QUESTIONS[step];
  const a = answers[q.id] ?? emptyAnswer();
  const last = step === QUESTIONS.length - 1;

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
        setWarn("Tell us at least the dish name or one ingredient so we can analyze it.");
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
      {intro}

      <div className="space-y-3">
        <div className="flex items-center justify-between text-small">
          <span className="font-medium text-muted">
            Question <span className="text-ink">{step + 1}</span> of {QUESTIONS.length}
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="font-medium text-muted hover:text-ink"
          >
            Start over
          </button>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="Questionnaire progress"
          aria-valuemin={1}
          aria-valuemax={QUESTIONS.length}
          aria-valuenow={step + 1}
        >
          <div
            className="h-full rounded-full bg-brand transition-all duration-500"
            style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }}
          />
        </div>
      </div>

      <div key={step} className="animate-rise space-y-5">
        <div>
          <h2 id={promptId} ref={prompt} tabIndex={-1} className="text-h2 outline-none">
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
            autoFocus={q.kind === "text"}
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
