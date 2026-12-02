import { STEPS, initialFlow, type FlowState } from "./flow";

/**
 * Keeps the analysis flow across a refresh, for this tab only.
 *
 * - The flow state (answers, detection, result) goes in sessionStorage.
 * - The photo goes in IndexedDB, which stores files as they are; a resized photo can
 *   be a few MB, too big for sessionStorage. Each tab has its own key, and photos left
 *   by closed tabs are deleted after a day.
 *
 * Storage can be missing or full (private browsing, quota), so every call here fails
 * quietly: the flow still works, it just isn't kept.
 */
const FLOW_KEY = "rootplate.flow";
const TAB_KEY = "rootplate.tab";
/** Bump when FlowState changes shape, so an old saved flow is ignored. */
const VERSION = 1;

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
    return { ...initialFlow, ...saved.state };
  } catch {
    return null;
  }
}

// --- Photo store -------------------------------------------------------------------

const DB = "rootplate";
const STORE = "photos";
const DAY_MS = 24 * 60 * 60 * 1000;

type Saved = { file: Blob; name: string; type: string; savedAt: number };

function tabId() {
  let id = sessionStorage.getItem(TAB_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(TAB_KEY, id);
  }
  return id;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// One transaction at a time, so a quick "save, then clear" can't finish out of order.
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

export async function savePhoto(file: File) {
  try {
    const id = tabId();
    const saved: Saved = { file, name: file.name, type: file.type, savedAt: Date.now() };
    await withStore("readwrite", (store) => {
      store.put(saved, id);
      // Photos from tabs closed more than a day ago.
      store.openCursor().onsuccess = function () {
        const cursor = this.result;
        if (!cursor) return;
        if (cursor.key !== id && (cursor.value as Saved).savedAt < Date.now() - DAY_MS) {
          cursor.delete();
        }
        cursor.continue();
      };
    });
  } catch {}
}

export async function loadPhoto(): Promise<File | null> {
  try {
    const saved = await withStore<Saved | undefined>("readonly", (store) => store.get(tabId()));
    return saved ? new File([saved.file], saved.name, { type: saved.type }) : null;
  } catch {
    return null;
  }
}

export async function clearPhoto() {
  try {
    await withStore("readwrite", (store) => store.delete(tabId()));
  } catch {}
}
