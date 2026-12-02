import type { Correction } from "@/lib/corrections";
import { isSendableKey } from "@/lib/admin-key";

/** The admin key, kept for this tab only. */
const KEY_STORAGE = "rootplate-admin-key";

// The key in memory too, for browsers where sessionStorage is blocked (then it lasts
// until the page is left).
let memoryKey = "";

export function readKey(): string {
  let key = memoryKey;
  try {
    key = sessionStorage.getItem(KEY_STORAGE) ?? memoryKey;
  } catch {}
  if (isSendableKey(key)) return key;
  // A key that can't be sent would make every request fail: drop it, ask again.
  forgetKey(key);
  return "";
}

export function saveKey(key: string) {
  memoryKey = key;
  try {
    sessionStorage.setItem(KEY_STORAGE, key);
  } catch {}
}

/**
 * A rejected key isn't kept, so reloading doesn't send it again (and count again). Only
 * the key that was refused: a late answer to an old key keeps a new one typed since.
 */
export function forgetKey(refused: string) {
  if (memoryKey === refused) memoryKey = "";
  try {
    if (sessionStorage.getItem(KEY_STORAGE) === refused) sessionStorage.removeItem(KEY_STORAGE);
  } catch {}
}

/** An admin request sent with `key` (the saved one unless given). */
export function request(url: string, init: RequestInit = {}, key = readKey()) {
  return fetch(url, {
    ...init,
    headers: { ...init.headers, "x-admin-token": key, "Content-Type": "application/json" },
  });
}

export type ListResult =
  | { kind: "ok"; items: Correction[] }
  | { kind: "auth"; message?: string }
  | { kind: "error"; message?: string };

/** The server's message for a refused request (too many wrong keys, a bad setup). */
export async function serverMessage(res: Response): Promise<string | undefined> {
  const body: { error?: unknown } | null = await res.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : undefined;
}

/** The list, or why it isn't there. Never rejects (a reply that isn't JSON is an error). */
export async function fetchCorrections(): Promise<ListResult> {
  try {
    return await loadList();
  } catch {
    return { kind: "error" };
  }
}

async function loadList(): Promise<ListResult> {
  const key = readKey();
  const res = await request("/api/corrections", {}, key).catch(() => null);
  // Too many wrong keys (429, with the server's message; the right key always works):
  // the key form stays, with that message. A 429 without one is a proxy's: an error.
  const message = res?.status === 429 ? await serverMessage(res) : undefined;
  if (res?.status === 401 || message) {
    forgetKey(key);
    return { kind: "auth", message };
  }
  if (!res?.ok) return { kind: "error", message: res ? await serverMessage(res) : undefined };
  // A reply without a list (a proxy's page, a fake in tests) is an error, not a crash.
  const { corrections }: { corrections?: unknown } = (await res.json()) ?? {};
  return Array.isArray(corrections) ? { kind: "ok", items: corrections } : { kind: "error" };
}
