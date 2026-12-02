/**
 * Keeps the flow's photo across a refresh, in IndexedDB (it stores files as they are;
 * a resized photo can be a few MB, too big for sessionStorage). Each photo is saved
 * under its flow's photo id.
 *
 * A duplicated tab copies sessionStorage, so two tabs can share a photo id. Each tab
 * holds a shared Web Lock on the photos it uses, and a photo is only deleted when no
 * tab holds it: when its flow drops it (a reset, a new photo), or once it is a day old
 * (tabs closed mid-flow), checked when the app starts or saves a photo.
 *
 * Known limit: a tab that holds no lock yet (a duplicate still loading) or any more (a
 * tab the browser discarded to save memory) can lose a shared photo to the other tab's
 * reset. It then says "We couldn't keep your photo" and carries on without it.
 *
 * Storage can be missing, full or slow (private browsing, quota), so every call fails
 * quietly: the flow still works, without its photo after a refresh.
 */
const DB = "rootplate";
const STORE = "photos";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Some browsers can leave opening pending; after this, carry on without the photo. */
const OPEN_TIMEOUT_MS = 8000;

type Saved = { file: Blob; name: string; type: string; savedAt: number };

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

// One transaction at a time, so a save and a delete can't finish out of order.
let queue: Promise<unknown> = Promise.resolve();

/** Runs requests in one transaction and closes the database after. */
function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const next = queue.then(async () => {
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
  });
  queue = next.catch(() => {});
  return next;
}

// --- Which tabs use a photo (Web Locks) --------------------------------------------

const lockName = (id: string) => `rootplate-photo-${id}`;
const locks = () => (typeof navigator !== "undefined" ? navigator.locks : undefined);
/** This tab's locks: how to release each, and a promise that settles once released. */
const held = new Map<string, { release: () => void; released: Promise<unknown> }>();

/** Marks a photo as used by this tab until `releasePhoto`. */
export function holdPhoto(id: string) {
  const l = locks();
  if (!l || held.has(id)) return;
  let release = () => {};
  const done = new Promise<void>((r) => (release = r));
  const released = l.request(lockName(id), { mode: "shared" }, () => done).catch(() => {});
  held.set(id, { release, released });
}

/** Deletes a photo unless a tab still uses it (without Web Locks, deletes it). */
async function deleteIfUnused(id: string) {
  const remove = () => withStore("readwrite", (store) => void store.delete(id));
  const l = locks();
  if (!l) return remove();
  await l.request(lockName(id), { ifAvailable: true }, async (lock) => {
    if (lock) await remove();
  });
}

/** Stops holding a photo without deleting it (the daily clean-up can then remove it). */
export function releaseHold(id: string) {
  held.get(id)?.release();
  held.delete(id);
}

// Photos this tab dropped, noted in sessionStorage until deleted: leaving the page can
// cut a deletion off, and the next start of the app in this tab finishes it.
const DROPS_KEY = "rootplate.photo-drops";

function drops(): string[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(DROPS_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function setDrops(list: string[]) {
  try {
    if (list.length) sessionStorage.setItem(DROPS_KEY, JSON.stringify(list));
    else sessionStorage.removeItem(DROPS_KEY);
  } catch {}
}

/** This tab is done with the photo: it is deleted unless another tab still uses it. */
export async function releasePhoto(id: string) {
  setDrops([...new Set([...drops(), id])]);
  const lock = held.get(id);
  held.delete(id);
  lock?.release();
  // Wait until the lock is really let go, or this tab would still count as a user.
  await lock?.released;
  try {
    await deleteIfUnused(id);
    // Deleted, or another tab uses it: either way this tab is done with it.
    setDrops(drops().filter((x) => x !== id));
  } catch {
    // Storage failed: keep it noted, and the next start tries again.
  }
}

/** Finishes deletions a page change cut off (except the photo this flow still uses). */
export async function finishDrops(keep: string | null) {
  const list = drops().filter((id) => id !== keep);
  const done = await Promise.all(
    list.map((id) =>
      deleteIfUnused(id).then(
        () => id,
        () => null,
      ),
    ),
  );
  setDrops(drops().filter((id) => !done.includes(id)));
}

// --- Save, load, clean up -----------------------------------------------------------

/** Saves the flow's photo under its id (and holds it for this tab). */
export async function savePhoto(id: string, file: File) {
  holdPhoto(id);
  try {
    const saved: Saved = { file, name: file.name, type: file.type, savedAt: Date.now() };
    await withStore("readwrite", (store) => void store.put(saved, id));
  } catch {}
  void prunePhotos();
}

/** The photo saved under this id, or null if it's gone or storage failed. */
export async function loadPhoto(id: string): Promise<File | null> {
  try {
    const saved = await withStore<Saved | undefined>("readonly", (store) => store.get(id));
    return saved ? new File([saved.file], saved.name, { type: saved.type }) : null;
  } catch {
    return null;
  }
}

/** Deletes photos more than a day old that no open tab uses. */
export async function prunePhotos() {
  try {
    const old: string[] = [];
    await withStore("readonly", (store) => {
      store.openCursor().onsuccess = function () {
        const cursor = this.result;
        if (!cursor) return;
        if ((cursor.value as Saved).savedAt < Date.now() - DAY_MS) old.push(String(cursor.key));
        cursor.continue();
      };
    });
    await Promise.all(old.map((id) => deleteIfUnused(id).catch(() => {})));
  } catch {}
}
