import { useSyncExternalStore } from "react";
import { STEPS, canShow, flowReducer, initialFlow, type FlowAction, type FlowState } from "./flow";
import { loadFlow, loadPhoto, prunePhotos, saveFlow, savePhoto } from "./flow-storage";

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
/** Settles once a photo being restored after a refresh is back (or isn't coming). */
let restoring: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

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

/** Applies an action, saves the flow, and gives a new step its own history entry. */
export function dispatchFlow(action: FlowAction) {
  const before = current().flow;
  const flow = flowReducer(before, action);
  saveFlow(flow);
  // A flow without a photo (after a reset, or the questions from the start) shows none.
  set({ flow, photo: flow.photoId ? current().photo : photoView(null) });
  if (entry && flow.step !== entry.step)
    writeEntry({ step: flow.step, index: entry.index + 1 }, true);
}

/** The preview for a file, freeing the previous one. */
function photoView(file: File | null): Photo | null {
  const old = current().photo;
  if (old) URL.revokeObjectURL(old.url);
  return file ? { file, url: URL.createObjectURL(file) } : null;
}

/**
 * Starts a new flow with this photo and keeps the photo for a refresh. The saved photo
 * isn't deleted on a reset (a duplicated tab may still show it): unused photos are
 * deleted after a day (see lib/flow-storage.ts).
 */
export function startWithPhoto(file: File) {
  const photoId = crypto.randomUUID();
  set({ photo: photoView(file) });
  dispatchFlow({ type: "photo", photoId });
  void savePhoto(photoId, file);
}

/** The photo to send, waiting for one that is still being restored after a refresh. */
export async function photoFile(): Promise<File | null> {
  await restoring;
  return current().photo?.file ?? null;
}

/** Clears the flow and goes back to its first history entry, so Back leaves the app. */
export function resetFlow() {
  const at = entry;
  // Move the entry first, so the reset doesn't push a history entry of its own.
  if (at && at.index > 0) {
    rewinding = true;
    entry = { step: "start", index: at.index };
  } else if (at && at.step !== "start") {
    writeEntry({ step: "start", index: 0 }, false);
  }
  dispatchFlow({ type: "reset" });
  if (at && at.index > 0) history.go(-at.index);
}

/**
 * Connects the flow to the browser history and restores the photo after a refresh.
 * `onTraverse` runs before Back or Forward changes the step (to cancel a request).
 * Returns the cleanup for an effect.
 */
export function connectHistory(onTraverse: () => void) {
  const flow = current().flow;
  const here = readEntry(history.state);
  entry = { step: flow.step, index: here?.index ?? 0 };
  if (here?.step !== flow.step) writeEntry(entry, false);
  const id = flow.photoId;
  if (id && !current().photo) {
    restoring = loadPhoto(id).then((file) => {
      // Only if the flow still wants this photo (no reset or new photo meanwhile).
      if (file && getFlow().photoId === id && !current().photo) set({ photo: photoView(file) });
    });
  }
  void prunePhotos(id);

  const onPop = (e: PopStateEvent) => {
    const to = readEntry(e.state);
    if (!to || !entry) return;
    if (rewinding) {
      rewinding = false;
      entry = { step: "start", index: to.index };
      if (to.step !== "start") writeEntry(entry, false);
      return;
    }
    onTraverse();
    // An entry whose data is gone (say, from before "start again") shows the start.
    const step = canShow(to.step, getFlow()) ? to.step : "start";
    entry = { step, index: to.index };
    if (step !== to.step) writeEntry(entry, false);
    const flow = flowReducer(getFlow(), { type: "go", step });
    saveFlow(flow);
    set({ flow });
  };
  addEventListener("popstate", onPop);
  return () => {
    removeEventListener("popstate", onPop);
    entry = null;
  };
}
