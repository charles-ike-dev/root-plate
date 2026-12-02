import { useSyncExternalStore } from "react";
import { STEPS, flowReducer, initialFlow, type FlowAction, type FlowState } from "./flow";
import { clearFlow, loadFlow, saveFlow } from "./flow-storage";
import {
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
 * Each step is a browser history entry ({ rootplate: { step, index, flow } } in
 * history.state, where flow is the meal's id), so Back and Forward move between steps
 * of the same meal; an entry from another meal shows the start. Next.js keeps this custom state on its own
 * history writes (see "pushState" in the Next.js linking docs).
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
/** The latest photo release, so "start again" can let it finish before leaving the page. */
let releasing: Promise<void> = Promise.resolve();
/** Set while "start again" rewinds history to the flow's first entry (index 0). */
let rewinding = false;
/** Set once the rewind's history.go has been sent (it waits briefly for the photo). */
let rewindSent = false;
/** Each rewind's number, so a delayed go only runs for the rewind still pending. */
let rewindToken = 0;
let rewindTimer: ReturnType<typeof setTimeout> | undefined;
const REWIND_MS = 3000;
const RELEASE_WAIT_MS = 500;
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
  if (push) history.pushState({ [KEY]: next }, "");
  else history.replaceState({ ...history.state, [KEY]: next }, "");
}

function current(): Snapshot {
  if (!snapshot) {
    const saved = loadFlow();
    // After a refresh, the history entry says which step was on screen, if it is this
    // meal's entry.
    const here = readEntry(history.state);
    const step = (here && here.flow === saved?.id ? here.step : saved?.step) ?? "start";
    snapshot = {
      flow: saved
        ? flowReducer(saved, { type: "restore", state: { ...saved, step } })
        : initialFlow,
      photo: null,
    };
  }
  return snapshot;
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
function apply(action: FlowAction, mode: "push" | "replace" = "push") {
  const before = current().flow;
  const flow = flowReducer(before, action);
  saveFlow(flow);
  // A flow without a photo (after a reset, or the questions from the start) shows none,
  // and a photo the flow no longer uses is deleted from the browser.
  set({ flow, photo: flow.photoId ? current().photo : photoView(null) });
  // (Kept while a duplicated tab still uses it: see lib/photo-store.ts. A photo that
  // failed to load may only be slow to open, so it is left for the daily clean-up.)
  if (before.photoId && before.photoId !== flow.photoId && action.type !== "photo-lost") {
    releasing = releasePhoto(before.photoId);
  }
  if (entry && (flow.step !== entry.step || flow.id !== entry.flow)) {
    const push = mode === "push" && flow.step !== entry.step;
    writeEntry({ step: flow.step, index: entry.index + (push ? 1 : 0), flow: flow.id }, push);
  }
  if (flow.step !== before.step) window.scrollTo({ top: 0, behavior: "smooth" });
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

/** Starts the questions as a new meal. */
export const startQuestions = () => apply({ type: "start-questions", id: newId() });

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
    // After a refresh, the first entry belongs to the earlier page, so going back loads
    // it anew: give the photo's deletion a moment to finish first.
    const settle = new Promise((r) => setTimeout(r, RELEASE_WAIT_MS));
    const token = ++rewindToken;
    rewindSent = false;
    void Promise.race([releasing, settle]).then(() => {
      // Not if a Back, a reset or leaving the page ended this rewind meanwhile.
      if (!rewinding || token !== rewindToken) return;
      rewindSent = true;
      history.go(-at.index);
    });
    // A last resort if the browser still can't go back: don't wait for ever.
    clearTimeout(rewindTimer);
    rewindTimer = setTimeout(rewindMissed, REWIND_MS);
  }
}

/** Forgets the flow, in memory and saved (after it broke the page). */
export function resetStore() {
  clearFlow();
  const { flow, photo } = current();
  if (flow.photoId) void releasePhoto(flow.photoId);
  if (photo) URL.revokeObjectURL(photo.url);
  snapshot = { flow: initialFlow, photo: null };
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
  const here = readEntry(history.state);
  entry = { step: flow.step, index: here?.index ?? 0, flow: flow.id };
  if (here?.step !== flow.step || here?.flow !== flow.id) writeEntry(entry, false);

  // A restore that lands after disconnecting (say, the page broke) must not save again.
  let connected = true;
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
  void prunePhotos();

  const path = location.pathname;
  const onPop = (e: PopStateEvent) => {
    // Back or Forward to another page of the app is that page's business.
    if (!entry || location.pathname !== path) return;
    // An entry without our key (say, Next.js replaced it) counts as the flow's start.
    const to = readEntry(e.state) ?? { step: "start" as const, index: 0, flow: null };
    const flow = getFlow();
    if (rewinding && rewindSent) {
      clearTimeout(rewindTimer);
      // The rewind landed (wherever the person's quick clicks left it): the entry
      // follows the flow as it is now, and nothing is cancelled.
      rewinding = false;
      entry = { step: flow.step, index: to.index, flow: flow.id };
      return writeEntry(entry, false);
    }
    // A Back or Forward before the rewind was sent: the person's move wins.
    clearTimeout(rewindTimer);
    rewinding = false;
    onTraverse();
    // An entry from another meal (say, from before "start again") shows the start.
    const step = to.flow === flow.id ? to.step : "start";
    entry = { step, index: to.index, flow: flow.id };
    if (step !== to.step || to.flow !== flow.id) writeEntry(entry, false);
    apply({ type: "go", step }, "replace");
  };
  addEventListener("popstate", onPop);
  return () => {
    connected = false;
    removeEventListener("popstate", onPop);
    entry = null;
    rewinding = false;
    clearTimeout(rewindTimer);
  };
}
