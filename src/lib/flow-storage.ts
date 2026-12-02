import { STEPS, initialFlow, type FlowState } from "./flow";
import { QUESTIONS } from "./questions";

/**
 * Keeps the analysis flow across a refresh, for this tab only.
 *
 * - The flow state (answers, detection, result) goes in sessionStorage.
 * - The photo goes in IndexedDB, which stores files as they are; a resized photo can
 *   be a few MB, too big for sessionStorage. It is saved under its flow's photo id and
 *   deleted when the flow stops using it (a reset, a new photo); see ownPhotos in
 *   flow-store.ts. Other photos (closed tabs, duplicated tabs) are deleted once unused
 *   for a day, when the app next starts or saves one.
 *
 * Storage can be missing or full (private browsing, quota), so every call here fails
 * quietly: the flow still works, it just isn't kept.
 */
const FLOW_KEY = "rootplate.flow";
/**
 * Bump when FlowState, Analysis or Detection change shape, so an old saved flow is
 * ignored instead of crashing the page. A test (flow-storage.test.ts) fails until it is.
 */
export const FLOW_VERSION = 1;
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
    (f.photoId === null || typeof f.photoId === "string") &&
    (f.detection === null || (isObject(f.detection) && Array.isArray(f.detection.foods))) &&
    (f.analysis === null || (isObject(f.analysis) && Array.isArray(f.analysis.foods)))
  );
}

export function saveFlow(state: FlowState) {
  try {
    if (state === initialFlow) sessionStorage.removeItem(FLOW_KEY);
    else sessionStorage.setItem(FLOW_KEY, JSON.stringify({ v: VERSION, state }));
  } catch {}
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

// --- Photo store -------------------------------------------------------------------

const DB = "rootplate";
const STORE = "photos";
const DAY_MS = 24 * 60 * 60 * 1000;

type Saved = { file: Blob; name: string; type: string; usedAt: number };
/** Some browsers can leave opening pending; after this, carry on without the photo. */
const OPEN_TIMEOUT_MS = 8000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      reject(new Error("The photo store didn't open in time."));
    }, OPEN_TIMEOUT_MS);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      clearTimeout(timer);
      if (timedOut) req.result.close();
      else resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
  });
}

// One transaction at a time, so a save and a load can't finish out of order.
let queue: Promise<unknown> = Promise.resolve();

/** Runs one request in a transaction and closes the database after. */
function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const next = queue.then(() => transact(mode, run));
  queue = next.catch(() => {});
  return next;
}

async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Saves the flow's photo under its id. */
export async function savePhoto(id: string, file: File) {
  try {
    const saved: Saved = { file, name: file.name, type: file.type, usedAt: Date.now() };
    await withStore("readwrite", (store) => void store.put(saved, id));
  } catch {}
  void prunePhotos(id);
}

/** The photo saved under this id, marked as used now so it isn't deleted. */
export async function loadPhoto(id: string): Promise<File | null> {
  try {
    const saved = await withStore<Saved | undefined>("readwrite", (store) => {
      const req = store.get(id);
      req.onsuccess = () => req.result && store.put({ ...req.result, usedAt: Date.now() }, id);
      return req;
    });
    return saved ? new File([saved.file], saved.name, { type: saved.type }) : null;
  } catch {
    return null;
  }
}

/** Deletes a photo its flow no longer uses (a reset, a new photo). */
export async function deletePhoto(id: string) {
  try {
    await withStore("readwrite", (store) => void store.delete(id));
  } catch {}
}

/** Deletes photos not used for a day (closed tabs), except the one this tab is showing. */
export async function prunePhotos(keep?: string | null) {
  try {
    await withStore("readwrite", (store) => {
      store.openCursor().onsuccess = function () {
        const cursor = this.result;
        if (!cursor) return;
        if (cursor.key !== keep && (cursor.value as Saved).usedAt < Date.now() - DAY_MS) {
          cursor.delete();
        }
        cursor.continue();
      };
    });
  } catch {}
}
