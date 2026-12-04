import { createHmac, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { serverKey } from "@/lib/server-key";

/**
 * Meal photos (ROO-24 · 14.4), private: in Supabase Storage (the owner's choice) when
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, else in data/photos on this
 * machine (development and tests). Nothing is ever public: a photo is shown through a
 * signed link that expires (`photoUrl`), and its path holds ids no one can guess.
 *
 * Guest photos are never stored here (ROO-113): the only copy stays in the guest's
 * browser. Only a signed-in person's saved meal has its photo stored, with a thumbnail
 * for lists, both deleted with the meal or the account.
 */

/** How long a guest's photo is kept on the server: never (a setting, ROO-113). */
export const GUEST_PHOTO_RETENTION_HOURS = 0;

/** A thumbnail's longest side, for lists (made in the browser by resizeImage, as JPEG). */
export const THUMBNAIL_SIDE = 320;

/** The photo types stored (the browser converts anything else to JPEG first). */
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof TYPES;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ID = new RegExp(`^${UUID}$`);
/**
 * A stored file's path: meals/<user id>/<meal id>/photo.<ext>, or thumb.jpg (thumbnails
 * are always JPEG, so a photo's thumbnail is found from its path). Nothing else.
 */
const PHOTO_PATH = new RegExp(`^meals/${UUID}/${UUID}/(photo\\.(jpg|png|webp)|thumb\\.jpg)$`);

/** Where a meal's photo is stored. Ids are checked: no path can escape. */
export function photoPath(userId: string, mealId: string, type: PhotoType) {
  const p = `${mealFolder(userId, mealId)}photo.${TYPES[type]}`;
  if (!PHOTO_PATH.test(p)) throw new Error("Not a meal photo path.");
  return p;
}

/** A person's folder (meals/<user>/), or one meal's (meals/<user>/<meal>/). */
function mealFolder(userId: string, mealId?: string) {
  // An empty meal id is refused, never taken for "the whole person".
  if (!ID.test(userId) || (mealId !== undefined && !ID.test(mealId))) {
    throw new Error("Not a user or meal id.");
  }
  return mealId === undefined ? `meals/${userId}/` : `meals/${userId}/${mealId}/`;
}

interface Store {
  put(p: string, bytes: Uint8Array, type: PhotoType): Promise<void>;
  signedUrl(p: string, seconds: number): Promise<string>;
  /** Removes these files (a missing one is no error). */
  remove(paths: string[]): Promise<void>;
  /** Removes everything under these folders (meals/<user>/ or meals/<user>/<meal>/). */
  removeFolders(folders: string[]): Promise<void>;
}

// --- Supabase Storage ----------------------------------------------------------------

/** Files listed or deleted per Storage call. */
const PAGE = 1000;

function supabase(): Store | null {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const bucket = process.env.SUPABASE_PHOTO_BUCKET || "meal-photos";
  const auth = { Authorization: `Bearer ${key}`, apikey: key };
  const call = async (what: string, res: Response) => {
    // The detail goes to the server log only; the response never names the storage.
    if (!res.ok) throw new Error(`Photo storage ${what} failed: ${res.status} ${await res.text()}`);
    return res;
  };
  return {
    async put(p, bytes, type) {
      await call(
        "upload",
        await fetch(`${url}/storage/v1/object/${bucket}/${p}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": type, "x-upsert": "true" },
          body: new Uint8Array(bytes), // a plain ArrayBuffer-backed copy, as fetch wants
        }),
      );
    },
    async signedUrl(p, seconds) {
      const res = await call(
        "link",
        await fetch(`${url}/storage/v1/object/sign/${bucket}/${p}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify({ expiresIn: seconds }),
        }),
      );
      const { signedURL } = (await res.json()) as { signedURL: string };
      return `${url}/storage/v1${signedURL}`;
    },
    async remove(paths) {
      // At most PAGE names per call; deleting a name that isn't there is no error.
      for (let i = 0; i < paths.length; i += PAGE) {
        await call(
          "delete",
          await fetch(`${url}/storage/v1/object/${bucket}`, {
            method: "DELETE",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify({ prefixes: paths.slice(i, i + PAGE) }),
          }),
        );
      }
    },
    async removeFolders(folders) {
      // Storage deletes by name, not folder: list each folder's files, page by page, then
      // delete them. Sub-folders (a person's meals) are emptied the same way.
      const names: string[] = [];
      const subfolders: string[] = [];
      for (const folder of folders) {
        for (let offset = 0; ; offset += PAGE) {
          const listed = await call(
            "list",
            await fetch(`${url}/storage/v1/object/list/${bucket}`, {
              method: "POST",
              headers: { ...auth, "Content-Type": "application/json" },
              body: JSON.stringify({ prefix: folder, limit: PAGE, offset }),
            }),
          );
          const entries = (await listed.json()) as { name: string; id: string | null }[];
          for (const e of entries) {
            // A file has an id; a sub-folder has none.
            (e.id ? names : subfolders).push(`${folder}${e.name}${e.id ? "" : "/"}`);
          }
          if (entries.length < PAGE) break;
        }
      }
      if (subfolders.length) await this.removeFolders(subfolders);
      await this.remove(names);
    },
  };
}

// --- this machine (development, tests) -------------------------------------------------

const localRoot = () => path.join(process.cwd(), "data", "photos");

/** A signed local link: the path and when it expires, with an HMAC under the server key. */
export function signLocal(p: string, expires: number): string {
  const payload = Buffer.from(JSON.stringify({ p, e: expires })).toString("base64url");
  const mac = createHmac("sha256", serverKey("photo-links")).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

/** The photo path a local link names, if its signature holds and it hasn't expired. */
export function verifyLocal(token: string, now = Date.now()): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, mac] = parts;
  if (!payload || !mac) return null;
  const expected = createHmac("sha256", serverKey("photo-links")).update(payload).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { p, e } = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      p: unknown;
      e: unknown;
    };
    return typeof p === "string" && PHOTO_PATH.test(p) && typeof e === "number" && e > now
      ? p
      : null;
  } catch {
    return null;
  }
}

/** Reads a locally stored photo (the local link route), with its type. */
export async function readLocal(p: string) {
  if (!PHOTO_PATH.test(p)) return null;
  try {
    const bytes = await fs.readFile(path.join(localRoot(), p));
    const ext = p.slice(p.lastIndexOf(".") + 1);
    const type = (Object.keys(TYPES) as PhotoType[]).find((t) => TYPES[t] === ext)!;
    return { bytes, type };
  } catch {
    return null;
  }
}

const local: Store = {
  async put(p, bytes) {
    const file = path.join(localRoot(), p);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
  },
  async signedUrl(p, seconds) {
    return `/api/photos/${signLocal(p, Date.now() + seconds * 1000)}`;
  },
  async remove(paths) {
    for (const p of paths) await fs.rm(path.join(localRoot(), p), { force: true });
  },
  async removeFolders(folders) {
    for (const folder of folders) {
      await fs.rm(path.join(localRoot(), folder), { recursive: true, force: true });
    }
  },
};

/** Supabase Storage when configured; this machine otherwise, outside production. */
function store(): Store {
  const remote = supabase();
  if (remote) return remote;
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EMBEDDED_DATABASE !== "1") {
    throw new Error("Photo storage isn't set up: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  return local;
}

// --- what the rest of the app uses ------------------------------------------------------

/**
 * Stores a saved meal's photo and its thumbnail (JPEG, THUMBNAIL_SIDE), replacing any
 * earlier ones; returns the photo's path for `meals.photo_path`. If either upload fails,
 * nothing of this meal's photos is left half-stored.
 */
export async function saveMealPhoto(
  userId: string,
  mealId: string,
  photo: { bytes: Uint8Array; type: PhotoType },
  thumb: Uint8Array,
): Promise<string> {
  const s = store();
  const photoAt = photoPath(userId, mealId, photo.type);
  try {
    await s.put(photoAt, photo.bytes, photo.type);
    await s.put(thumbPathOf(photoAt), thumb, "image/jpeg");
  } catch (err) {
    await s.removeFolders([mealFolder(userId, mealId)]).catch((cleanup: unknown) => {
      console.error("[photos] Couldn't clean up after a failed upload:", cleanup);
    });
    throw err;
  }
  // A photo saved again in another type: the old file goes (the thumbnail was replaced).
  const stale = (Object.keys(TYPES) as PhotoType[])
    .filter((t) => t !== photo.type)
    .map((t) => photoPath(userId, mealId, t));
  await s.remove(stale);
  return photoAt;
}

/** The thumbnail's path, next to a stored photo (always JPEG). */
export function thumbPathOf(photoAt: string): string {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  return photoAt.replace(/\/photo\.\w+$/, "/thumb.jpg");
}

/**
 * A link to a stored photo or thumbnail that works for `seconds` (an hour for pages,
 * longer for an email or a shared result, up to its expiry).
 */
export async function photoUrl(photoAt: string, seconds = 60 * 60): Promise<string> {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  return store().signedUrl(photoAt, seconds);
}

/** Deletes a meal's photo and thumbnail (when the meal is deleted). */
export async function deleteMealPhotos(userId: string, mealId: string): Promise<void> {
  return store().removeFolders([mealFolder(userId, mealId)]);
}

/** Deletes every photo a person has (when the account is deleted). */
export async function deleteUserPhotos(userId: string): Promise<void> {
  return store().removeFolders([mealFolder(userId)]);
}
