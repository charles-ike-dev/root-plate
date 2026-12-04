import { createHmac, randomBytes, timingSafeEqual } from "crypto";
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
 * A stored file's path: meals/<user id>/<meal id>/<version>/photo.<ext>, or thumb.jpg
 * next to it (thumbnails are always JPEG, so a photo's thumbnail is found from its path).
 * Each save writes a new version, so a failed or overlapping save never touches the
 * files a meal already points to. Nothing else is a photo path.
 */
const PHOTO_PATH = new RegExp(
  `^meals/${UUID}/${UUID}/[0-9a-f]{32}/(photo\\.(jpg|png|webp)|thumb\\.jpg)$`,
);

/** A person's folder (meals/<user>/), or one meal's (meals/<user>/<meal>/). */
function mealFolder(userId: string, mealId?: string) {
  // An empty meal id is refused, never taken for "the whole person".
  if (!ID.test(userId) || (mealId !== undefined && !ID.test(mealId))) {
    throw new Error("Not a user or meal id.");
  }
  return mealId === undefined ? `meals/${userId}/` : `meals/${userId}/${mealId}/`;
}

/** The version folder a stored photo is in (meals/<user>/<meal>/<version>/). */
const versionFolder = (photoAt: string) => photoAt.slice(0, photoAt.lastIndexOf("/") + 1);

interface Store {
  put(p: string, bytes: Uint8Array, type: PhotoType): Promise<void>;
  signedUrl(p: string, seconds: number): Promise<string>;
  /** Removes everything under these folders (a person's, a meal's or a version's). */
  removeFolders(folders: string[]): Promise<void>;
}

// --- Supabase Storage ----------------------------------------------------------------

/** Files listed or deleted per Storage call, and folders worked on at once. */
const PAGE = 1000;
const AT_ONCE = 8;

const supabaseSettings = () => {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url, key } : null;
};

function supabase(): Store | null {
  const settings = supabaseSettings();
  if (!settings) return null;
  const { url, key } = settings;
  const bucket = process.env.SUPABASE_PHOTO_BUCKET?.trim() || "meal-photos";
  const auth = { Authorization: `Bearer ${key}`, apikey: key };
  const call = async (what: string, res: Response) => {
    // The detail goes to the server log only; the response never names the storage.
    if (!res.ok) throw new Error(`Photo storage ${what} failed: ${res.status} ${await res.text()}`);
    return res;
  };
  const json = (body: unknown) => ({
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const remove = async (names: string[]) => {
    // Deleting a name that isn't there is no error.
    for (let i = 0; i < names.length; i += PAGE) {
      await call(
        "delete",
        await fetch(`${url}/storage/v1/object/${bucket}`, {
          ...json({ prefixes: names.slice(i, i + PAGE) }),
          method: "DELETE",
        }),
      );
    }
  };
  /** Empties one folder: its files a page at a time, its sub-folders a few at once. */
  const removeFolder = async (folder: string): Promise<void> => {
    const subfolders: string[] = [];
    // Listed by name, so the sub-folders already found come before anything not yet
    // seen; deleting a page's files shifts what's left, so each page starts just past
    // those sub-folders (they stay listed until emptied).
    for (;;) {
      const listed = await call(
        "list",
        await fetch(
          `${url}/storage/v1/object/list/${bucket}`,
          json({
            prefix: folder,
            limit: PAGE,
            offset: subfolders.length,
            sortBy: { column: "name", order: "asc" },
          }),
        ),
      );
      const entries = (await listed.json()) as { name: string; id: string | null }[];
      // A file has an id; a sub-folder has none.
      const files = entries.filter((e) => e.id).map((e) => `${folder}${e.name}`);
      subfolders.push(...entries.filter((e) => !e.id).map((e) => `${folder}${e.name}/`));
      await remove(files);
      if (entries.length < PAGE) break;
    }
    for (let i = 0; i < subfolders.length; i += AT_ONCE) {
      await Promise.all(subfolders.slice(i, i + AT_ONCE).map(removeFolder));
    }
  };
  return {
    async put(p, bytes, type) {
      await call(
        "upload",
        await fetch(`${url}/storage/v1/object/${bucket}/${p}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": type },
          body: new Uint8Array(bytes), // a plain ArrayBuffer-backed copy, as fetch wants
        }),
      );
    },
    async signedUrl(p, seconds) {
      const res = await call(
        "link",
        await fetch(`${url}/storage/v1/object/sign/${bucket}/${p}`, json({ expiresIn: seconds })),
      );
      const { signedURL } = (await res.json()) as { signedURL: string };
      return `${url}/storage/v1${signedURL}`;
    },
    async removeFolders(folders) {
      for (const folder of folders) await removeFolder(folder);
    },
  };
}

// --- this machine (development, tests) -------------------------------------------------

const localRoot = () => path.join(process.cwd(), "data", "photos");
const mac = (payload: string) =>
  createHmac("sha256", serverKey("photo-links")).update(payload).digest("base64url");

/** A signed local link: the path and when it expires, with an HMAC under the server key. */
export function signLocal(p: string, expires: number): string {
  const payload = Buffer.from(JSON.stringify({ p, e: expires })).toString("base64url");
  return `${payload}.${mac(payload)}`;
}

/** The photo path a local link names, if its signature holds and it hasn't expired. */
export function verifyLocal(token: string, now = Date.now()): string | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, given] = parts;
  // Compared as text, so other spellings of the same bytes don't pass.
  const a = Buffer.from(given);
  const b = Buffer.from(mac(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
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
  async removeFolders(folders) {
    for (const folder of folders) {
      await fs.rm(path.join(localRoot(), folder), { recursive: true, force: true });
    }
  },
};

/** Why photos can't be stored as configured, or null. Checked at startup in production. */
export function photoStorageProblem(): string | null {
  if (supabaseSettings()) return null;
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EMBEDDED_DATABASE !== "1") {
    return "Photo storage isn't set up: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.";
  }
  return null;
}

/**
 * Why signed links won't show on the pages, or null: the CSP allows images from
 * *.supabase.co only (security-headers.ts), as it's fixed before SUPABASE_URL is known.
 */
export function photoLinkProblem(): string | null {
  const settings = supabaseSettings();
  if (!settings) return null;
  try {
    const { protocol, hostname } = new URL(settings.url);
    if (protocol === "https:" && hostname.endsWith(".supabase.co")) return null;
  } catch {
    return "SUPABASE_URL isn't a URL.";
  }
  return (
    "SUPABASE_URL isn't an https://<project>.supabase.co address, so the Content Security " +
    "Policy will block its photo links (add its origin to img-src in security-headers.ts)."
  );
}

/** Supabase Storage when configured; this machine otherwise, outside production. */
function store(): Store {
  const remote = supabase();
  if (remote) return remote;
  const problem = photoStorageProblem();
  if (problem) throw new Error(problem);
  return local;
}

// --- what the rest of the app uses ------------------------------------------------------

/**
 * Stores a saved meal's photo and its thumbnail (JPEG, THUMBNAIL_SIDE) as a new version,
 * and returns the photo's path for `meals.photo_path`. If an upload fails, only this
 * version's files are removed, and the meal's current photo is untouched. Once the new
 * path is saved, pass the one it replaces to `deletePhoto`.
 */
export async function saveMealPhoto(
  userId: string,
  mealId: string,
  photo: { bytes: Uint8Array; type: PhotoType },
  thumb: Uint8Array,
): Promise<string> {
  const s = store();
  const folder = `${mealFolder(userId, mealId)}${randomBytes(16).toString("hex")}/`;
  const photoAt = `${folder}photo.${TYPES[photo.type]}`;
  try {
    await s.put(photoAt, photo.bytes, photo.type);
    await s.put(thumbPathOf(photoAt), thumb, "image/jpeg");
  } catch (err) {
    await s.removeFolders([folder]).catch((cleanup: unknown) => {
      console.error("[photos] Couldn't clean up after a failed upload:", cleanup);
    });
    throw err;
  }
  return photoAt;
}

/** The thumbnail's path, next to a stored photo (always JPEG). */
export function thumbPathOf(photoAt: string): string {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  return `${versionFolder(photoAt)}thumb.jpg`;
}

/**
 * A link to a stored photo or thumbnail that works for `seconds` (an hour for pages,
 * longer for an email or a shared result, up to its expiry).
 */
export async function photoUrl(photoAt: string, seconds = 60 * 60): Promise<string> {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  return store().signedUrl(photoAt, seconds);
}

/** Deletes one stored photo and its thumbnail (a version a meal no longer points to). */
export async function deletePhoto(photoAt: string): Promise<void> {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  return store().removeFolders([versionFolder(photoAt)]);
}

/** Deletes every version of a meal's photo (when the meal is deleted). */
export async function deleteMealPhotos(userId: string, mealId: string): Promise<void> {
  return store().removeFolders([mealFolder(userId, mealId)]);
}

/**
 * Deletes every photo a person has (when the account is deleted). Many meals take many
 * Storage calls, so the account-deletion ticket should run this as a background job.
 */
export async function deleteUserPhotos(userId: string): Promise<void> {
  return store().removeFolders([mealFolder(userId)]);
}
