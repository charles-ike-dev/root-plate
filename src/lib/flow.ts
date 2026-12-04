import type { Analysis, Detection, NameFix } from "./schema";
import { QUESTIONS, buildDescription, hasFoodInfo, isAnswered, type Answers } from "./questions";

/**
 * The analysis flow as plain data, so it can be saved across a refresh and each step
 * can be a history entry:
 *
 *   start ─ photo ─▶ confirm ─ yes ─────────────────▶ result
 *     │                 └─ no ─▶ questions ─▶ review ─▶ result
 *     └─ no photo ──────────────▶ questions ─▶ review ─▶ result
 */
export const STEPS = ["start", "confirm", "questions", "review", "result"] as const;
export type Step = (typeof STEPS)[number];

/** Each step's URL. The pages live in src/app/(flow); "start" is the home page. */
export const STEP_PATHS: Record<Step, string> = {
  start: "/",
  confirm: "/analyse/confirm",
  questions: "/analyse/questions",
  review: "/analyse/review",
  result: "/analyse/result",
};

/** Each step's tab title (with " · Rootplate" after it); the start uses the site's title. */
export const STEP_TITLES: Record<Step, string | null> = {
  start: null,
  confirm: "Confirm your meal",
  questions: "About your meal",
  review: "Check your answers",
  result: "Your results",
};

/** The step a URL path shows, or null for a page outside the flow. */
export function stepFromPath(path: string): Step | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return STEPS.find((s) => STEP_PATHS[s] === clean) ?? null;
}

/** Shown after a re-analysis with corrected names: only "saved" when the server saved them. */
type SaveNote = "saved" | "partly-saved" | "not-saved";
/**
 * What the result says about the person's renames: how their saving went, and
 * ("unusable") whether one had no letter or digit and was kept out (ROO-135).
 */
export type CorrectionNote = SaveNote | "unusable" | `unusable+${SaveNote}`;
export const CORRECTION_NOTES: readonly CorrectionNote[] = [
  "saved",
  "partly-saved",
  "not-saved",
  "unusable",
  "unusable+saved",
  "unusable+partly-saved",
  "unusable+not-saved",
];

export type FlowState = {
  step: Step;
  /**
   * Which meal this is: a new id when a flow starts (a photo, or the questions from the
   * start), null after a reset. History entries carry it, so an entry from an earlier
   * meal is recognised and shows the start.
   */
  id: string | null;
  /**
   * The id of this flow's photo in the browser's photo store, or null with no photo.
   * A new id for each photo; only a duplicated tab (a copy of this flow) shares one.
   */
  photoId: string | null;
  detection: Detection | null;
  answers: Answers;
  /** The question on screen, so Back and a refresh return to it. */
  questionIndex: number;
  /** The text the analysis was (or will be) made from. */
  description: string;
  analysis: Analysis | null;
  /**
   * The answers (as their description) when the analysis was made, so a result goes
   * stale when they change and comes back when they are changed back.
   */
  resultAnswers: string;
  /** Shown once with a new result: not kept for a refresh, cleared on leaving the step. */
  correctionNote: CorrectionNote | null;
  /** Name fixes the server saved for this meal, so a retry doesn't send them twice. */
  savedFixes: string[];
  /** Fixes that only changed the case or spacing: nothing to save or thank for. */
  sameFixes: string[];
};

export const initialFlow: FlowState = {
  step: "start",
  id: null,
  photoId: null,
  detection: null,
  answers: {},
  questionIndex: 0,
  description: "",
  analysis: null,
  resultAnswers: "",
  correctionNote: null,
  savedFixes: [],
  sameFixes: [],
};

export type FlowAction =
  | { type: "reset" }
  /** A new photo starts a new flow. */
  | { type: "photo"; id: string; photoId: string }
  | { type: "detected"; detection: Detection }
  /** Starts the questions with nothing from an earlier meal. */
  | { type: "start-questions"; id: string }
  | { type: "open-questions"; at?: number }
  | { type: "progress"; answers: Answers; index: number }
  | { type: "answered"; answers: Answers }
  | { type: "analysed"; analysis: Analysis; description: string; note: CorrectionNote | null }
  | { type: "fixes-sent"; saved: string[]; same: string[] }
  | { type: "clear-note" }
  /** The photo couldn't be restored after a refresh. */
  | { type: "photo-lost" }
  | { type: "go"; step: Step }
  | { type: "restore"; state: FlowState };

/** Whether a step has what it needs to be shown (after Back, Forward or a refresh). */
export function canShow(step: Step, s: FlowState): boolean {
  switch (step) {
    case "confirm":
      // Confirming needs the photo the check was made from.
      return !!s.detection?.isFood && !!s.photoId;
    case "review":
      // What "Review answers" would accept: answers changed on the way back can break it.
      return (
        hasFoodInfo(s.answers) &&
        QUESTIONS.every((q) => q.optional || isAnswered(q, s.answers[q.id]))
      );
    case "result":
      // Answers changed since the analysis was made (and not changed back) make it stale.
      return !!s.analysis && buildDescription(s.answers) === s.resultAnswers;
    default:
      return true;
  }
}

/**
 * The step to show for a wanted one (after Back, Forward or a refresh). With answers in
 * progress, a result or review that can't be shown falls back to where they are made.
 */
export function stepToShow(step: Step, s: FlowState): Step {
  if (canShow(step, s)) return step;
  const answering = Object.keys(s.answers).length > 0;
  if (answering && (step === "result" || step === "review")) {
    return canShow("review", s) ? "review" : "questions";
  }
  return "start";
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

export function flowReducer(s: FlowState, a: FlowAction): FlowState {
  switch (a.type) {
    case "reset":
      return initialFlow;
    case "photo":
      return { ...initialFlow, id: a.id, photoId: a.photoId };
    case "detected":
      return { ...s, detection: a.detection, step: a.detection.isFood ? "confirm" : "start" };
    case "start-questions":
      return { ...initialFlow, id: a.id, step: "questions" };
    case "open-questions":
      return { ...s, step: "questions", questionIndex: a.at ?? 0 };
    case "progress":
      return { ...s, answers: a.answers, questionIndex: a.index };
    case "answered":
      return {
        ...s,
        answers: a.answers,
        description: buildDescription(a.answers),
        step: "review",
      };
    case "analysed":
      return {
        ...s,
        analysis: a.analysis,
        resultAnswers: buildDescription(s.answers),
        description: a.description,
        correctionNote: a.note,
        step: "result",
      };
    case "fixes-sent":
      return {
        ...s,
        savedFixes: union(s.savedFixes, a.saved),
        sameFixes: union(s.sameFixes, a.same),
      };
    case "clear-note":
      return { ...s, correctionNote: null };
    case "photo-lost":
      // Confirming a photo that can't be shown makes no sense: start again from a photo.
      return { ...s, photoId: null, step: s.step === "confirm" ? "start" : s.step };
    case "go": {
      const step = stepToShow(a.step, s);
      return { ...s, step, correctionNote: step === s.step ? s.correctionNote : null };
    }
    case "restore":
      return { ...a.state, step: stepToShow(a.state.step, a.state) };
  }
}

/**
 * When the person rejected the photo check and named the dish in the questions, the
 * correction to send for review (the detected foods to the dish they named).
 */
export function dishCorrection(s: FlowState): NameFix | undefined {
  const dish = s.answers.dish?.other.trim();
  const original = s.detection?.isFood ? s.detection.foods.map((f) => f.name).join(" + ") : "";
  return dish && original && original.toLowerCase() !== dish.toLowerCase()
    ? { original, corrected: dish }
    : undefined;
}

/** The step before this one in the flow (the flow header's Back). */
export function previousStep(s: FlowState): Step {
  switch (s.step) {
    case "review":
      return "questions";
    case "questions":
      return canShow("confirm", s) ? "confirm" : "start";
    default:
      return "start";
  }
}

/**
 * Trimmed and ignoring case, as the server compares names. The server also takes US and
 * UK spellings as the same food (`sameFood`) and answers "same" without saving; this key
 * doesn't, as a rename to the UK spelling is still one the person wants to see.
 */
export const fixKey = (f: NameFix) => `${f.original.trim()}=>${f.corrected.trim()}`.toLowerCase();

/** What to tell the person about all the real fixes for this meal, not only the last request. */
export function correctionNoteFor(
  fixes: NameFix[],
  saved: string[],
  same: string[],
  unusable = 0,
): CorrectionNote | null {
  const real = fixes.filter((f) => !same.includes(fixKey(f)));
  const done = real.filter((f) => saved.includes(fixKey(f))).length;
  const note: SaveNote | null = !real.length
    ? null
    : done === real.length
      ? "saved"
      : done > 0
        ? "partly-saved"
        : "not-saved";
  // A name with no letter or digit (an emoji) can't be used: said with the rest (ROO-135).
  if (unusable > 0) return note ? `unusable+${note}` : "unusable";
  return note;
}
