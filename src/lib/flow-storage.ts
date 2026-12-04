import { CORRECTION_NOTES, STEPS, initialFlow, type FlowState } from "./flow";
import { QUESTIONS } from "./questions";

/**
 * Keeps the analysis flow (answers, detection, result) across a refresh, for this tab
 * only, in sessionStorage. The photo is kept by lib/photo-store.ts.
 *
 * Storage can be missing or full (private browsing, quota), so every call here fails
 * quietly: the flow still works, it just isn't kept.
 */
const FLOW_KEY = "rootplate.flow";
/**
 * Bump when FlowState, Analysis or Detection change shape, so an old saved flow is
 * ignored instead of crashing the page. A test (flow-storage.test.ts) fails until it is.
 * Bump too when a question's options are renamed: saved answers keep the old text, which
 * no option would match (no test can see that one).
 */
export const FLOW_VERSION = 5;
const VERSION = FLOW_VERSION;

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isStrings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

/** A light check of what the screens read, against storage edited by hand or by an extension. */
function looksValid(f: FlowState) {
  return (
    isObject(f.answers) &&
    Object.values(f.answers).every(
      (a) => isObject(a) && isStrings(a.choices) && typeof a.other === "string",
    ) &&
    isStrings(f.savedFixes) &&
    isStrings(f.sameFixes) &&
    typeof f.description === "string" &&
    typeof f.resultAnswers === "string" &&
    (f.photoId === null || typeof f.photoId === "string") &&
    (f.id === null || typeof f.id === "string") &&
    (f.correctionNote === null || CORRECTION_NOTES.includes(f.correctionNote)) &&
    (f.detection === null || (isObject(f.detection) && Array.isArray(f.detection.foods))) &&
    (f.analysis === null || (isObject(f.analysis) && Array.isArray(f.analysis.foods)))
  );
}

export function saveFlow(state: FlowState) {
  try {
    if (state === initialFlow) sessionStorage.removeItem(FLOW_KEY);
    else {
      // The correction note is shown once, not again after a refresh.
      const kept = { ...state, correctionNote: null };
      sessionStorage.setItem(FLOW_KEY, JSON.stringify({ v: VERSION, state: kept }));
    }
  } catch {
    // Full storage: forget the flow rather than keep an older one a refresh would show.
    try {
      sessionStorage.removeItem(FLOW_KEY);
    } catch {}
  }
}

export function loadFlow(): FlowState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(FLOW_KEY) ?? "null");
    if (saved?.v !== VERSION || !STEPS.includes(saved.state?.step)) return null;
    const flow: FlowState = { ...initialFlow, ...saved.state };
    if (!looksValid(flow)) return null;
    // The questions can change between visits: never point past the last one.
    const last = QUESTIONS.length - 1;
    flow.questionIndex = Math.max(0, Math.min(last, Math.trunc(flow.questionIndex) || 0));
    return flow;
  } catch {
    return null;
  }
}

/** Forgets the saved flow (after it broke the page, say). */
export function clearFlow() {
  try {
    sessionStorage.removeItem(FLOW_KEY);
  } catch {}
}
