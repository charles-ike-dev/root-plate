import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { stripImageMetadata } from "@/lib/image-bytes";
import type { ImageType } from "@/lib/photo-rules";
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

/** The photo types stored: the app's own (photo-rules.ts), each with its file extension. */
const TYPES: Record<ImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export type PhotoType = ImageType;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ID = new RegExp(`^${UUID}$`);
/**
 * A stored file's path: meals/<user id>/<meal id>/<version>/photo.<ext>, or thumb.jpg
 * next to it (thumbnails are always JPEG, so a photo's thumbnail is found from its path).
 * Each save writes a new version, so a failed or overlapping save never touches the
 * files a meal already points to. Nothing else is a photo path.
 */
const PHOTO_PATH = new RegExp(
  `^meals/${UUID}/${UUID}/[0-9a-f]{32}/(photo\\.(${Object.values(TYPES).join("|")})|thumb\\.jpg)$`,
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

/** Files listed or deleted per Storage call, folders worked on at once, and how long a call may take. */
const PAGE = 1000;
const AT_ONCE = 8;
const STORAGE_TIMEOUT_MS = 15_000;

/**
 * SUPABASE_URL as a bare origin, or null if it isn't one: https, as the service key
 * travels with every call (http only for a Supabase on this machine), and no path.
 */
function storageUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    const scheme = u.protocol === "https:" || (u.protocol === "http:" && local);
    return scheme && u.pathname === "/" && !u.search && !u.hash ? u.origin : null;
  } catch {
    return null;
  }
}

const supabaseSettings = () => {
  const raw = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const url = raw && storageUrl(raw);
  return url && key ? { url, key } : null;
};

function supabase(): Store | null {
  const settings = supabaseSettings();
  if (!settings) return null;
  const { url, key } = settings;
  const bucket = process.env.SUPABASE_PHOTO_BUCKET?.trim() || "meal-photos";
  const auth = { Authorization: `Bearer ${key}`, apikey: key };
  /** A Storage call, bounded in time; a failure's detail goes to the server log only. */
  const call = async (what: string, path: string, init: RequestInit) => {
    const res = await fetch(`${url}/storage/v1/object/${path}`, {
      ...init,
      signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Photo storage ${what} failed: ${res.status} ${await res.text()}`);
    return res;
  };
  /** A call whose answer isn't needed: its body is let go, so the connection is reused. */
  const send = async (what: string, path: string, init: RequestInit) => {
    await (await call(what, path, init)).body?.cancel();
  };
  const json = (body: unknown) => ({
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const remove = async (names: string[]) => {
    // Deleting a name that isn't there is no error.
    for (let i = 0; i < names.length; i += PAGE) {
      await send("delete", bucket, {
        ...json({ prefixes: names.slice(i, i + PAGE) }),
        method: "DELETE",
      });
    }
  };
  /**
   * Empties one folder. Listing always starts from the top and repeats until the folder
   * is empty, so files or meals added or removed meanwhile can't shift a page past an
   * entry. Each pass deletes its files and empties its sub-folders (a few at once), which
   * then drop out of the listing.
   */
  const removeFolder = async (folder: string): Promise<void> => {
    let before = "";
    for (;;) {
      const listed = await call(
        "list",
        `list/${bucket}`,
        json({ prefix: folder, limit: PAGE, offset: 0 }),
      );
      const entries = (await listed.json()) as { name: string; id: string | null }[];
      if (!entries.length) return;
      // A pass that finds exactly what the last one left means deleting isn't working.
      const seen = JSON.stringify(entries.map((e) => e.name));
      if (seen === before) throw new Error(`Photo storage delete failed: ${folder} won't empty`);
      before = seen;
      // A file has an id; a sub-folder has none.
      await remove(entries.filter((e) => e.id).map((e) => `${folder}${e.name}`));
      const subfolders = entries.filter((e) => !e.id).map((e) => `${folder}${e.name}/`);
      for (let i = 0; i < subfolders.length; i += AT_ONCE) {
        await Promise.all(subfolders.slice(i, i + AT_ONCE).map(removeFolder));
      }
    }
  };
  return {
    async put(p, bytes, type) {
      await send("upload", `${bucket}/${p}`, {
        method: "POST",
        headers: { ...auth, "Content-Type": type },
        body: new Uint8Array(bytes), // a plain ArrayBuffer-backed copy, as fetch wants
      });
    },
    async signedUrl(p, seconds) {
      const res = await call("link", `sign/${bucket}/${p}`, json({ expiresIn: seconds }));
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
    // A missing photo fails here too, as Supabase's sign call does.
    await fs.access(path.join(localRoot(), p)).catch(() => {
      throw new Error("Photo storage link failed: 404 not found");
    });
    return `/api/photos/${signLocal(p, Date.now() + seconds * 1000)}`;
  },
  async removeFolders(folders) {
    for (const folder of folders) {
      await fs.rm(path.join(localRoot(), folder), { recursive: true, force: true });
    }
  },
};

/** Why photos can't be stored as configured, or null. Checked at startup. */
export function photoStorageProblem(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  if (raw && !storageUrl(raw)) {
    return "SUPABASE_URL isn't the project's https:// address (https://<project>.supabase.co, no path).";
  }
  if (supabaseSettings()) return null;
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EMBEDDED_DATABASE !== "1") {
    return "Photo storage isn't set up: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.";
  }
  return null;
}

/**
 * Why signed links might not show on the pages, or null. The CSP's img-src allows the
 * SUPABASE_URL the app was built with, or any *.supabase.co project if it had none
 * (security-headers.ts), so another address must also be set when building.
 */
export function photoLinkProblem(): string | null {
  const settings = supabaseSettings();
  if (!settings) return null;
  const { protocol, hostname } = new URL(settings.url);
  if (protocol === "https:" && hostname.endsWith(".supabase.co")) return null;
  return (
    "SUPABASE_URL isn't an https://<project>.supabase.co address: set it when building " +
    "too, or the Content Security Policy will block its photo links."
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
 * version's files are removed, and the meal's current photo is untouched (an upload that
 * timed out may still land after that; it stays, unused, until the meal is deleted).
 * Once the new path is saved, pass the one it replaces to `deletePhoto`.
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
  // Location and camera data never reach storage (ROO-135): a file whose metadata can't
  // be removed isn't stored at all.
  const cleanPhoto = stripImageMetadata(photo.bytes, photo.type);
  const cleanThumb = stripImageMetadata(thumb, "image/jpeg");
  if (!cleanPhoto || !cleanThumb) throw new Error("Not a photo that can be stored.");
  try {
    await s.put(photoAt, cleanPhoto, photo.type);
    await s.put(thumbPathOf(photoAt), cleanThumb, "image/jpeg");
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
 * A link to a stored photo or thumbnail that works for `seconds`, a whole number (an
 * hour for pages, longer for an email or a shared result, up to its expiry). Supabase's
 * links are absolute; local ones (development) are relative to the app, so resolve them
 * against the site's address for an email. A photo that isn't there (any more) rejects,
 * in both stores: a page listing many should catch each and show no photo.
 */
export async function photoUrl(photoAt: string, seconds = 60 * 60): Promise<string> {
  if (!PHOTO_PATH.test(photoAt)) throw new Error("Not a meal photo path.");
  if (!Number.isInteger(seconds) || seconds < 1) throw new Error("Not a link lifetime.");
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
