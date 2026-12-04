import { createHash, randomBytes } from "crypto";

/**
 * A secret key for one purpose (hashing addresses, signing photo links), derived from
 * the server's admin secret so it's the same on every instance. Without ADMIN_TOKEN
 * (development), a key for this process only. Changing ADMIN_TOKEN changes every key:
 * rate limit counts start again and photo links already given out stop working.
 */

// Kept on globalThis, so every copy of this module in the process (each route's bundle,
// a module reloaded in development) signs and checks with the same key.
const g = globalThis as { __rootplateServerKeys?: Map<string, Buffer> };
const processKeys = (g.__rootplateServerKeys ??= new Map<string, Buffer>());

export function serverKey(purpose: string): Buffer {
  // Trimmed, as admin.ts reads it.
  const secret = process.env.ADMIN_TOKEN?.trim();
  if (secret) return createHash("sha256").update(`rootplate.${purpose}:${secret}`).digest();
  let key = processKeys.get(purpose);
  if (!key) processKeys.set(purpose, (key = randomBytes(32)));
  return key;
}
