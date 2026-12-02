import { useSyncExternalStore } from "react";
import { STEPS, flowReducer, initialFlow, type FlowAction, type FlowState } from "./flow";
import { deletePhoto, loadFlow, loadPhoto, prunePhotos, saveFlow, savePhoto } from "./flow-storage";

/**
 * The analysis flow for this tab, kept outside React so it can be restored after a
 * refresh without a setState in an effect: the server renders the empty flow, and
 * the browser reads the saved one (useSyncExternalStore switches over after hydration).
 *
 * Each step is a browser history entry ({ rootplate: { step, index } } in history.state),
 * so Back and Forward move between steps. Next.js keeps this custom state on its own
 * history writes (see "pushState" in the Next.js linking docs).
 */
export type Photo = { file: File; url: string };
type Snapshot = { flow: FlowState; photo: Photo | null };
type Entry = { step: FlowState["step"]; index: number };

const SERVER: Snapshot = { flow: initialFlow, photo: null };
const KEY = "rootplate";

let snapshot: Snapshot | null = null;
/** The history entry on screen; null until `connectHistory` runs. */
let entry: Entry | null = null;
/** Set while "start again" rewinds history to the flow's first entry. */
let rewinding = false;
let rewindTimer: ReturnType<typeof setTimeout> | undefined;
const REWIND_MS = 1000;

function endRewind() {
  rewinding = false;
  clearTimeout(rewindTimer);
}
/** Settles once a photo being restored after a refresh is back (or isn't coming). */
let restoring: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
/**
 * Photos added in this page. Only these are deleted when the flow drops them: a photo
 * restored after a refresh may also belong to a duplicated tab (which copies
 * sessionStorage), so it is left for the daily clean-up instead.
 */
const ownPhotos = new Set<string>();

function readEntry(state: unknown): Entry | null {
  const e = (state as Record<string, Entry> | null)?.[KEY];
  return e && STEPS.includes(e.step) && Number.isInteger(e.index) ? e : null;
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
    // After a refresh, the history entry says which step was on screen.
    const step = readEntry(history.state)?.step ?? saved?.step ?? "start";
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
  const dropped = before.photoId !== flow.photoId ? before.photoId : null;
  if (dropped && ownPhotos.delete(dropped)) void deletePhoto(dropped);
  if (entry && flow.step !== entry.step) {
    const push = mode === "push";
    writeEntry({ step: flow.step, index: entry.index + (push ? 1 : 0) }, push);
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
  ownPhotos.add(photoId);
  set({ photo: photoView(file) });
  apply({ type: "photo", photoId });
  void savePhoto(photoId, file);
}

/** The photo to send, waiting for one that is still being restored after a refresh. */
export async function photoFile(): Promise<File | null> {
  await restoring;
  return current().photo?.file ?? null;
}

/** Clears the flow and goes back to its first history entry, so Back leaves the app. */
export function resetFlow() {
  // A second reset (say, a double click) before the rewind lands must not go back again.
  if (rewinding) return apply({ type: "reset" });
  const at = entry;
  // Move the entry first, so the reset doesn't push a history entry of its own.
  if (at && at.index > 0) {
    rewinding = true;
    entry = { step: "start", index: at.index };
  } else if (at && at.step !== "start") {
    writeEntry({ step: "start", index: 0 }, false);
  }
  apply({ type: "reset" });
  if (at && at.index > 0) {
    history.go(-at.index);
    // If the browser can't go that far back, no popstate comes: don't wait for one.
    clearTimeout(rewindTimer);
    rewindTimer = setTimeout(endRewind, REWIND_MS);
  }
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
  entry = { step: flow.step, index: here?.index ?? 0 };
  if (here?.step !== flow.step) writeEntry(entry, false);

  const id = flow.photoId;
  if (id && !current().photo) {
    restoring = loadPhoto(id).then((file) => {
      // Only if the flow still wants this photo (no reset or new photo meanwhile).
      if (getFlow().photoId !== id || current().photo) return;
      if (file) return set({ photo: photoView(file) });
      // On start the photo isn't in use, so there's nothing to say.
      if (getFlow().step !== "start") onPhotoLost(getFlow().step);
      apply({ type: "photo-lost" }, "replace");
    });
  }
  void prunePhotos(id);

  const path = location.pathname;
  const onPop = (e: PopStateEvent) => {
    // Back or Forward to another page of the app is that page's business.
    if (!entry || location.pathname !== path) return;
    // An entry without our key (say, Next.js replaced it) counts as the flow's start.
    const to = readEntry(e.state) ?? { step: "start", index: 0 };
    if (rewinding) {
      endRewind();
      entry = { step: "start", index: to.index };
      if (to.step !== "start" || !readEntry(e.state)) writeEntry(entry, false);
      return;
    }
    onTraverse();
    // An entry whose data is gone (say, from before "start again") shows another step.
    entry = { step: to.step, index: to.index };
    if (!readEntry(e.state)) writeEntry(entry, false);
    apply({ type: "go", step: to.step }, "replace");
  };
  // A tab in use keeps its photo from being deleted as unused by another tab.
  const onVisible = () => {
    const photoId = getFlow().photoId;
    if (document.visibilityState === "visible" && photoId) void loadPhoto(photoId);
  };
  addEventListener("popstate", onPop);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    removeEventListener("popstate", onPop);
    document.removeEventListener("visibilitychange", onVisible);
    entry = null;
    endRewind();
  };
}
