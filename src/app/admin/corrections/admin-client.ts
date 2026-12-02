import type { Correction } from "@/lib/corrections";

/** The admin key, kept for this tab only. */
const KEY_STORAGE = "rootplate-admin-key";

/** Only printable ASCII can go in an HTTP header (a pasted curly quote or dash can't). */
export const sendable = (key: string) =>
  [...key].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0x7e);

function readKey(): string {
  try {
    const key = sessionStorage.getItem(KEY_STORAGE) ?? "";
    if (sendable(key)) return key;
    // A key that can't be sent would make every request fail: drop it, ask again.
    sessionStorage.removeItem(KEY_STORAGE);
  } catch {}
  return "";
}

export function saveKey(key: string) {
  try {
    sessionStorage.setItem(KEY_STORAGE, key);
  } catch {}
}

/** A rejected key isn't kept, so reloading doesn't send it again (and count again). */
export function forgetKey() {
  try {
    sessionStorage.removeItem(KEY_STORAGE);
  } catch {}
}

export function request(url: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    headers: { ...init.headers, "x-admin-token": readKey(), "Content-Type": "application/json" },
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
  const res = await request("/api/corrections").catch(() => null);
  if (res?.status === 401 || res?.status === 429) {
    // (A 429 only ever answers a wrong key: the right one always works.)
    forgetKey();
    // Too many wrong keys: the key form stays, with the server's message.
    return { kind: "auth", message: res.status === 429 ? await serverMessage(res) : undefined };
  }
  if (!res?.ok) return { kind: "error", message: res ? await serverMessage(res) : undefined };
  // A reply without a list (a proxy's page, a fake in tests) is an error, not a crash.
  const { corrections }: { corrections?: unknown } = (await res.json()) ?? {};
  return Array.isArray(corrections) ? { kind: "ok", items: corrections } : { kind: "error" };
}
