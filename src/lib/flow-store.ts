import { useSyncExternalStore } from "react";
import {
  STEPS,
  STEP_PATHS,
  canShow,
  flowReducer,
  initialFlow,
  stepFromPath,
  type FlowAction,
  type FlowState,
} from "./flow";
import { clearFlow, loadFlow, saveFlow } from "./flow-storage";
import {
  finishDrops,
  holdPhoto,
  loadPhoto,
  prunePhotos,
  releaseHold,
  releasePhoto,
  savePhoto,
} from "./photo-store";

/**
 * The analysis flow for this tab, kept outside React so it can be restored after a
 * refresh without a setState in an effect: the server renders the empty flow, and
 * the browser reads the saved one (useSyncExternalStore switches over after hydration).
 *
 * Each step has its own URL (STEP_PATHS) and is a browser history entry
 * ({ rootplate: { step, index, flow } } in history.state, where flow is the meal's id),
 * so Back and Forward move between steps of the same meal; an entry from another meal
 * shows the start. Steps change the URL with the native pushState (shallow routing):
 * the (flow) layout renders the flow, so no page needs to load, and Next.js keeps this
 * custom state on its own history writes (see "pushState" in the Next.js linking docs).
 */
export type Photo = { file: File; url: string };
type Snapshot = { flow: FlowState; photo: Photo | null };
/** A history entry: the step, its place in the flow's entries, and which meal. */
type Entry = { step: FlowState["step"]; index: number; flow: string | null };

const SERVER: Snapshot = { flow: initialFlow, photo: null };
const KEY = "rootplate";

let snapshot: Snapshot | null = null;
/** The history entry on screen; null until `connectHistory` runs. */
let entry: Entry | null = null;
/** Set when the flow leaves the screen: the next mount works out its step again. */
let remount = false;
/** Set while "start again" rewinds history to the flow's first entry (index 0). */
let rewinding = false;
let rewindTimer: ReturnType<typeof setTimeout> | undefined;
const REWIND_MS = 3000;
/** A photo being restored after a refresh: settles once it is back (or isn't coming). */
let restoring: { id: string; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();

function readEntry(state: unknown): Entry | null {
  const e = (state as Record<string, Entry> | null)?.[KEY];
  return e && STEPS.includes(e.step) && Number.isInteger(e.index)
    ? { ...e, flow: typeof e.flow === "string" ? e.flow : null }
    : null;
}

function writeEntry(next: Entry, push: boolean) {
  entry = next;
  // Next.js copies its own keys into the new state, so only ours are passed.
  // A query string or hash (say, a campaign link) is kept while the page stays the
  // same; connectHistory drops only a hash naming a section, once scrolled to it.
  const path = STEP_PATHS[next.step];
  const url = path === location.pathname ? path + location.search + location.hash : path;
  // Without Next.js's own keys, also when replacing: it then copies them in and updates
  // its router to the URL (state that already has them would skip that, and a pending
  // Back or Forward would put the old URL back). Other keys on the entry are kept.
  if (push) history.pushState({ [KEY]: next }, "", url);
  else history.replaceState({ ...withoutNextKeys(history.state), [KEY]: next }, "", url);
}

function withoutNextKeys(state: unknown): Record<string, unknown> {
  const rest = { ...(state as Record<string, unknown> | null) };
  delete rest.__NA;
  delete rest.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return rest;
}

/**
 * The flow to show for the URL and history entry, from a meal (saved, or kept in memory
 * while the flow wasn't on screen). The URL says the step, unless the entry belongs to
 * another meal. The questions opened anew (no entry of ours, say a bookmark) never touch
 * a meal in progress: with one, they show the start, like "/", with the meal kept for
 * Back; with none, they open as a new meal. Other steps can only show the given meal.
 */
export function flowForUrl(given: FlowState | null): FlowState {
  let meal = given;
  const here = readEntry(history.state);
  const otherMeal = !!here && here.flow !== meal?.id;
  const path = stepFromPath(location.pathname);
  // Entries written before steps had URLs are all at "/": their own step counts.
  const legacy = !!here && !otherMeal && path === "start" && here.step !== "start";
  let step = otherMeal ? "start" : legacy ? here.step : (path ?? "start");
  if (step === "questions" && !here && meal?.step !== "questions") {
    // Opened anew: never over a meal in progress (the start, meal kept); otherwise a
    // new meal, without anything left from an earlier try (say, a photo that wasn't
    // food). The flow releases a replaced meal's photo when it connects.
    if (hasMeal(meal)) step = "start";
    else meal = null;
  }
  return withId(
    meal
      ? flowReducer(meal, { type: "restore", state: { ...meal, step } })
      : step === "questions"
        ? { ...initialFlow, step }
        : initialFlow,
  );
}

function current(): Snapshot {
  if (!snapshot) {
    if (stepFromPath(location.pathname) === null) {
      // Built while the address still shows another page (a client navigation into the
      // flow updates it only at commit): the meal as saved, at its own step; the step
      // for the URL is worked out on mount (syncOnMount), once the URL is right.
      snapshot = { flow: loadFlow() ?? initialFlow, photo: null };
      remount = true;
    } else {
      snapshot = { flow: flowForUrl(loadFlow()), photo: null };
    }
  }
  return snapshot;
}

/** The step of the meal in progress (in memory, else saved), for links back to it. */
export function resumeStep(): FlowState["step"] | null {
  const meal = snapshot?.flow ?? loadFlow();
  if (!meal) return null;
  if (meal.step !== "start") return meal.step;
  // Shown at the start only because of a URL ("/" opened again): its furthest step.
  const furthest = (["result", "review", "confirm"] as const).find((s) => canShow(s, meal));
  return furthest ?? (Object.keys(meal.answers).length ? "questions" : null);
}

/**
 * Gets the meal in progress ready to open at its resume step (see resumeStep), for a
 * link back to it, and returns that step's URL ("/" with no meal). The meal is saved at
 * that step, so opening its URL shows it rather than treating it as opened anew.
 */
export function resumeMeal(): string {
  const step = resumeStep();
  const meal = snapshot?.flow ?? loadFlow();
  if (!step || !meal) return STEP_PATHS.start;
  const at = { ...meal, step };
  saveFlow(at);
  if (snapshot) snapshot = { ...snapshot, flow: at };
  return STEP_PATHS[step];
}

/**
 * Called by the flow's layout effect when it is on screen again after another page
 * (remounted, or revealed by Next.js's Activity): the same meal and photo, at the step
 * the URL now asks for. A layout effect runs after Next.js has updated the URL and
 * before the paint, so the step the flow left on never shows.
 */
export function syncOnMount(): boolean {
  if (!remount || !snapshot) return false;
  remount = false;
  set({ flow: flowForUrl(snapshot.flow) });
  return true;
}

/** Whether a flow holds a meal worth keeping (a photo, answers or a result). */
function hasMeal(flow: FlowState | null): boolean {
  return (
    !!flow &&
    // A photo that wasn't food (or wasn't checked) isn't a meal in progress.
    (!!flow.detection?.isFood || !!flow.analysis || Object.keys(flow.answers).length > 0)
  );
}

/**
 * Questions reached without "start-questions" (a URL opened directly, Back or Forward
 * into a meal with no id) start a meal of their own, so history entries of other meals
 * never count as this one's.
 */
function withId(flow: FlowState): FlowState {
  return flow.step === "questions" && !flow.id ? { ...flow, id: newId() } : flow;
}

function set(next: Partial<Snapshot>) {
  snapshot = { ...current(), ...next };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useFlowSnapshot = () => useSyncExternalStore(subscribe, current, () => SERVER);
export const getFlow = () => current().flow;

/** The preview for a file, freeing the previous one. */
function photoView(file: File | null): Photo | null {
  const old = current().photo;
  if (old) URL.revokeObjectURL(old.url);
  return file ? { file, url: URL.createObjectURL(file) } : null;
}

/**
 * Applies an action and saves the flow. A new step gets its own history entry (or
 * replaces the current one, for a step changed by Back or Forward) and starts at the top.
 */
function apply(action: FlowAction, mode: "push" | "replace" = "push", toTop = true) {
  const before = current().flow;
  const flow = withId(flowReducer(before, action));
  saveFlow(flow);
  // A flow without a photo (after a reset, or the questions from the start) shows none,
  // and a photo the flow no longer uses is deleted from the browser.
  set({ flow, photo: flow.photoId ? current().photo : photoView(null) });
  // (Kept while a duplicated tab still uses it: see lib/photo-store.ts. A photo that
  // failed to load may only be slow to open, so it is left for the daily clean-up.)
  if (before.photoId && before.photoId !== flow.photoId && action.type !== "photo-lost") {
    void releasePhoto(before.photoId);
  }
  if (entry && (flow.step !== entry.step || flow.id !== entry.flow)) {
    // While "start again" is still rewinding, a new step replaces the entry: the rewind
    // lands on the first entry and writes the flow's step there.
    const push = mode === "push" && flow.step !== entry.step && !rewinding;
    writeEntry({ step: flow.step, index: entry.index + (push ? 1 : 0), flow: flow.id }, push);
  }
  if (toTop && flow.step !== before.step) window.scrollTo({ top: 0, behavior: motion() });
}

export const dispatchFlow = (action: FlowAction) => apply(action);

const newId = () =>
  // randomUUID needs a secure context (HTTPS or localhost); a phone testing the dev
  // server over the local network doesn't have one.
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** Starts a new flow with this photo and keeps the photo for a refresh. */
export function startWithPhoto(file: File) {
  const photoId = newId();
  set({ photo: photoView(file) });
  apply({ type: "photo", id: newId(), photoId });
  void savePhoto(photoId, file);
}

/** The photo to send, waiting for one that is still being restored after a refresh. */
export async function photoFile(): Promise<File | null> {
  // Only this meal's photo is worth waiting for.
  if (restoring && restoring.id === getFlow().photoId) await restoring.done;
  return current().photo?.file ?? null;
}

/** The rewind never landed (the browser couldn't go back): the start replaces this entry. */
function rewindMissed() {
  if (!rewinding) return;
  rewinding = false;
  const flow = getFlow();
  if (entry) writeEntry({ step: flow.step, index: entry.index, flow: flow.id }, false);
}

/** Makes the address bar show the step on screen (rewriting this entry if needed). */
function urlFollows() {
  const flow = getFlow();
  if (entry && stepFromPath(location.pathname) !== flow.step) {
    writeEntry({ step: flow.step, index: entry.index, flow: flow.id }, false);
  }
}

/** Shows the start (the meal kept, as Back would), scrolled to one of its sections. */
export function showStart(section?: string) {
  // A section already on screen (the result's own disclaimer, say): just scroll to it.
  if (section && document.getElementById(section)) return scrollToSection(section);
  const was = getFlow().step;
  // One scroll only: to the section if there is one, else to the top.
  apply({ type: "go", step: "start" }, "push", !section);
  if (section) scrollToSection(section);
  else if (was === "start") window.scrollTo({ top: 0, behavior: motion() });
}

/** Scrolls to a section of the page once the step on screen has rendered it. */
function scrollToSection(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: motion() }));
}

/** Smooth scrolling, unless the person asked for reduced motion. */
function motion(): ScrollBehavior {
  return matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/** Starts the questions as a new meal. */
export const startQuestions = () => apply({ type: "start-questions", id: newId() });

/** The step before this one in the flow, for a Back that has no history entry to use. */
export function previousStep(flow: FlowState): FlowState["step"] {
  switch (flow.step) {
    case "review":
      return "questions";
    case "questions":
      return canShow("confirm", flow) ? "confirm" : "start";
    default:
      return "start";
  }
}

/**
 * The flow header's Back: the previous history entry when this meal has one (the
 * browser's Back, so Forward still works), otherwise the step before.
 */
export function stepBack() {
  if (entry && entry.index > 0) return history.back();
  apply({ type: "go", step: previousStep(getFlow()) }, "replace");
}

/** Clears the flow and goes back to its first history entry, so Back leaves the app. */
export function resetFlow() {
  // A second reset (say, a double click) before the rewind lands must not go back again.
  if (rewinding) return apply({ type: "reset" });
  const at = entry;
  // Browsers keep about 50 entries: a long meal's first entry may be gone. Then the
  // start replaces the current entry instead.
  const rewind = !!at && at.index > 0 && at.index < history.length;
  // Move the entry first, so the reset doesn't push a history entry of its own.
  if (rewind) {
    rewinding = true;
    entry = { step: "start", index: at.index, flow: null };
  } else if (at && (at.step !== "start" || at.flow)) {
    writeEntry({ step: "start", index: at.index, flow: null }, false);
  }
  apply({ type: "reset" });
  if (rewind) {
    // (After a refresh this loads the earlier page anew; a photo deletion it cuts off
    // finishes when the app starts again: see finishDrops in lib/photo-store.ts.)
    history.go(-at.index);
    // A last resort if the browser still can't go back: don't wait for ever.
    clearTimeout(rewindTimer);
    rewindTimer = setTimeout(rewindMissed, REWIND_MS);
  }
}

/** Forgets the flow, in memory and saved (after it broke the page). */
export function resetStore() {
  // The snapshot as it is: working anything out from the flow that broke could throw.
  // If it broke before there was one, the saved flow still names its photo.
  let photoId = snapshot?.flow.photoId;
  if (!snapshot) {
    try {
      photoId = loadFlow()?.photoId;
    } catch {}
  }
  clearFlow();
  if (photoId) void releasePhoto(photoId);
  if (snapshot?.photo) URL.revokeObjectURL(snapshot.photo.url);
  snapshot = { flow: initialFlow, photo: null };
  remount = false;
}

/**
 * Connects the flow to the browser history and restores the photo after a refresh.
 * `onTraverse` runs before Back or Forward changes the step (to cancel a request), and
 * `onPhotoLost` when the flow's photo couldn't be restored, with the step it was on.
 * Returns the cleanup for an effect.
 */
export function connectHistory(
  onTraverse: () => void,
  onPhotoLost: (step: FlowState["step"]) => void,
) {
  const flow = current().flow;
  // A saved meal replaced on the way in (the questions opened anew) frees its photo.
  const replaced = loadFlow()?.photoId;
  if (replaced && replaced !== flow.photoId) void releasePhoto(replaced);
  // A meal opened from a URL (the questions, directly) is saved, so a refresh keeps it.
  saveFlow(flow);
  // A restore that lands after disconnecting (say, the page broke) must not save again.
  let connected = true;

  // The first history write waits a moment: on a first load this effect runs before
  // Next.js's own (children first), which patches history.replaceState to keep its keys
  // and router in step; a write before that would drop them, and Back would reload.
  queueMicrotask(() => {
    if (!connected) return;
    // Arriving with a section in the URL (say, "How it works" from another page): the
    // step it is on has only just rendered, after Next.js looked for it.
    if (location.hash.length > 1) {
      let id = location.hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // A hash that isn't valid percent-encoding (say "#50%off"): used as it is.
      }
      // Once the step has rendered: a section of the page is scrolled to, then dropped
      // from the address so it can't go stale (a refresh restores the scroll position
      // instead). Any other hash is left alone.
      requestAnimationFrame(() => {
        const section = document.getElementById(id);
        if (!section) return;
        section.scrollIntoView({ behavior: motion() });
        // (Without Next.js's own keys, so its router takes the new address too.)
        const url = location.pathname + location.search;
        history.replaceState(withoutNextKeys(history.state), "", url);
      });
    }
    const flow = getFlow();
    const here = readEntry(history.state);
    if (!here) {
      // A new entry (a first load, or a link into the flow from another page): the URL
      // says the step. With nothing to show there, it is the start, and the URL follows.
      entry = { step: flow.step, index: 0, flow: flow.id };
      const wanted = stepFromPath(location.pathname) ?? "start";
      if (wanted === "questions" && flow.step !== "questions" && !hasMeal(flow)) {
        // The questions opened anew from a link, with no meal in progress: a new meal.
        apply({ type: "start-questions", id: newId() }, "replace");
      } else if (wanted === "questions" && flow.step !== "questions") {
        // ... with a meal in progress: the start, with the meal kept (see flowForUrl).
        apply({ type: "go", step: "start" }, "replace");
      } else if (wanted !== flow.step) {
        apply({ type: "go", step: wanted }, "replace");
      }
      const now = getFlow();
      writeEntry({ step: now.step, index: 0, flow: now.id }, false);
    } else if (here.flow !== flow.id || here.step !== flow.step) {
      // Back on this page from another one (say, Corrections): show what Back or
      // Forward within the page would, the entry's step for this meal, the start for
      // another.
      entry = { ...here };
      apply({ type: "go", step: here.flow === flow.id ? here.step : "start" }, "replace");
      urlFollows();
    } else {
      // A refresh: the entry matches. Only the URL may differ (a hand-edited address,
      // or an entry written before steps had URLs).
      entry = { ...here };
      urlFollows();
    }
  });

  const id = flow.photoId;
  if (id) holdPhoto(id);
  if (id && !current().photo) {
    const done = loadPhoto(id).then((file) => {
      // Only if the flow still wants this photo (no reset or new photo meanwhile).
      if (!connected || getFlow().photoId !== id || current().photo) return;
      if (file) return set({ photo: photoView(file) });
      // On start the photo isn't in use, so there's nothing to say.
      if (getFlow().step !== "start") onPhotoLost(getFlow().step);
      apply({ type: "photo-lost" }, "replace");
      // Not deleted (it may only have been slow to open), but no longer held here.
      releaseHold(id);
    });
    restoring = { id, done };
  }
  void finishDrops(id);
  void prunePhotos();

  const onPop = (e: PopStateEvent) => {
    // Back or Forward to another page of the app is that page's business.
    if (!entry || stepFromPath(location.pathname) === null) return;
    // An entry without our key (say, Next.js replaced it) counts as the flow's start.
    const to = readEntry(e.state) ?? { step: "start" as const, index: 0, flow: null };
    const flow = getFlow();
    if (rewinding) {
      clearTimeout(rewindTimer);
      // The rewind landed (wherever the person's quick clicks left it): the entry
      // follows the flow as it is now, and nothing is cancelled.
      rewinding = false;
      entry = { step: flow.step, index: to.index, flow: flow.id };
      return writeEntry(entry, false);
    }
    onTraverse();
    // An entry from another meal (say, from before "start again") shows the start.
    const step = to.flow === flow.id ? to.step : "start";
    entry = { step, index: to.index, flow: flow.id };
    if (step !== to.step || to.flow !== flow.id) writeEntry(entry, false);
    apply({ type: "go", step }, "replace");
    urlFollows();
  };
  addEventListener("popstate", onPop);
  return () => {
    connected = false;
    // The meal and its photo stay in memory (storage may not have kept them); the next
    // mount works out the step from the URL again (see syncOnMount).
    remount = true;
    removeEventListener("popstate", onPop);
    entry = null;
    rewinding = false;
    clearTimeout(rewindTimer);
  };
}
