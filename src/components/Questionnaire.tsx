"use client";

import { useState } from "react";
import {
  QUESTIONS,
  NONE,
  emptyAnswer,
  hasFoodInfo,
  isAnswered,
  type Answers,
} from "@/lib/questions";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "./icons";
import { Card, btn } from "./ui";

const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-small font-medium transition active:scale-[0.97] ${
    on
      ? "border-brand bg-brand-soft text-brand-strong"
      : "border-line-strong bg-surface text-ink hover:border-brand/50 hover:bg-surface-2"
  }`;

export function Questionnaire({
  initial,
  initialStep = 0,
  intro,
  onDone,
  onCancel,
}: {
  initial: Answers;
  initialStep?: number;
  intro?: React.ReactNode;
  onDone: (answers: Answers) => void;
  onCancel: () => void;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [step, setStep] = useState(initialStep);
  const [warn, setWarn] = useState<string | null>(null);
  const q = QUESTIONS[step];
  const a = answers[q.id] ?? emptyAnswer();
  const last = step === QUESTIONS.length - 1;

  const set = (next: Partial<typeof a>) => {
    setWarn(null);
    setAnswers({ ...answers, [q.id]: { ...a, ...next } });
  };

  function toggle(option: string) {
    if (q.kind === "single") {
      set({ choices: a.choices[0] === option ? [] : [option] });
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
          <h2 className="text-h2 font-bold tracking-tight">{q.prompt}</h2>
          <p className="mt-1 text-small text-muted">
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
          <div className="flex flex-wrap gap-2">
            {q.options.map((o) => {
              const on = a.choices.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() => toggle(o)}
                >
                  {on && <CheckIcon className="size-4" />}
                  {o}
                </button>
              );
            })}
          </div>
        )}

        {(q.kind === "text" || q.allowOther) && (
          <input
            autoFocus={q.kind === "text"}
            className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-body-m placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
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
        <button
          type="button"
          disabled={step === 0}
          onClick={() => {
            setWarn(null);
            setStep(step - 1);
          }}
          className={btn.secondary}
          aria-label="Previous question"
        >
          <ArrowLeftIcon />
        </button>
        <button type="button" onClick={next} className={`${btn.primary} flex-1`}>
          {last ? "Review answers" : skippable ? "Skip" : "Next"}
          <ArrowRightIcon />
        </button>
      </div>
    </Card>
  );
}
