import { asc, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { corrections } from "@/db/schema";

/**
 * Corrected food names, in the database's `corrections` table (ROO-22 · 14.2).
 *
 * New corrections start as "pending" and are only shown to Claude once an admin
 * approves them, so one bad or malicious correction cannot mislead everyone.
 */
export type CorrectionStatus = "pending" | "approved";

export type Correction = {
  id: string;
  original: string;
  corrected: string;
  context: string; // the user's description, if any
  createdAt: string;
  status: CorrectionStatus;
};

/** Stop accepting new corrections when this many are waiting for review. */
export const MAX_PENDING = 500;

/** How long a photo check or analysis waits for corrections before going on without. */
export const CORRECTIONS_WAIT_MS = 3000;

const toCorrection = (row: typeof corrections.$inferSelect): Correction => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

// Ids come from the address bar or a request body: anything that isn't a UUID matches
// nothing, rather than making Postgres refuse the query.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every correction, oldest first. */
export async function listCorrections(): Promise<Correction[]> {
  const rows = await (
    await db()
  )
    .select()
    .from(corrections)
    .orderBy(asc(corrections.createdAt), asc(corrections.id));
  return rows.map(toCorrection);
}

/**
 * A database call that gives up after `ms`: the caller moves on (the call itself may
 * still finish later). Covers waiting for a free connection, which no timeout inside the
 * database can.
 */
async function within<T>(ms: number, work: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The database didn't answer in ${ms} ms.`)), ms);
  });
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** How long saving one correction may take, connecting and the lock included. */
const SAVE_WAIT_MS = 8000;

/** Saves a correction for review. Returns null when the review queue is full. */
export function addCorrection(
  c: Pick<Correction, "original" | "corrected" | "context">,
): Promise<Correction | null> {
  return within(SAVE_WAIT_MS, () => save(c));
}

async function save(c: Pick<Correction, "original" | "corrected" | "context">) {
  return (await db()).transaction(async (tx) => {
    // A stalled database or a held lock fails in seconds, not whenever the host gives up.
    await tx.execute(sql`set local statement_timeout = '5s'`);
    await tx.execute(sql`set local lock_timeout = '5s'`);
    // One addition at a time, so two at once can't both take the last free place.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('rootplate.corrections.add'))`);
    const [{ pending }] = await tx
      .select({ pending: count() })
      .from(corrections)
      .where(eq(corrections.status, "pending"));
    if (pending >= MAX_PENDING) return null;
    // The app's clock, not the database's: the same one every other date here uses.
    const [row] = await tx
      .insert(corrections)
      .values({ ...c, createdAt: new Date() })
      .returning();
    return toCorrection(row);
  });
}

export async function setCorrectionStatus(id: string, status: CorrectionStatus): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const rows = await (
    await db()
  )
    .update(corrections)
    .set({ status })
    .where(eq(corrections.id, id))
    .returning({ id: corrections.id });
  return rows.length > 0;
}

export async function deleteCorrection(id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const rows = await (
    await db()
  )
    .delete(corrections)
    .where(eq(corrections.id, id))
    .returning({ id: corrections.id });
  return rows.length > 0;
}

/** The approved corrections, oldest first (the only ones that ever reach the AI). */
async function approvedCorrections(): Promise<Correction[]> {
  const rows = await (
    await db()
  )
    .select()
    .from(corrections)
    .where(eq(corrections.status, "approved"))
    .orderBy(asc(corrections.createdAt), asc(corrections.id));
  return rows.map(toCorrection);
}

/**
 * US words as their UK ones (singular and plural), for matching only: a correction saved
 * before the app spoke UK English (ROO-10) still matches a meal described the UK way
 * ("yogurt" and "yoghurt"), and both spellings of one correction count together. Names
 * still reach the AI as people wrote them ("Cilantro lime rice" is a dish's own name).
 * Only words that mean the same thing in both: not "soda" (soda bread), "chips"/"fries"
 * (US chips are UK crisps) or "cilantro" (in the US, the leaf; coriander is the seed).
 */
const UK_WORD = new Map(
  [
    ["yogurt", "yoghurt"],
    ["zucchini", "courgette"],
    ["eggplant", "aubergine"],
    ["fiber", "fibre"],
    ["flavor", "flavour"],
    ["flavored", "flavoured"],
    ["flavoring", "flavouring"],
    ["flavorful", "flavourful"],
  ].flatMap(([us, uk]) => [
    [us, uk],
    [`${us}s`, `${uk}s`],
  ]),
);

const ukWord = (w: string) => UK_WORD.get(w) ?? w;

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2)
      .map(ukWord),
  );

/** A name in lower case with UK spellings, so "Yogurt bowl" and "Yoghurt bowl" are one. */
const sameName = (s: string) => s.toLowerCase().replace(/\p{L}+/gu, ukWord);

/**
 * Whether two names are the same food, ignoring case and US/UK spelling: "Zucchini" →
 * "Courgette" teaches the AI nothing, so it is neither saved nor sent.
 */
export const sameFood = (a: string, b: string) => sameName(a.trim()) === sameName(b.trim());

/**
 * Pick the approved corrections most likely to help with this request:
 * keyword overlap with the description first, then the most frequent, then the most recent.
 * Duplicate original -> corrected pairs are collapsed.
 */
export async function relevantCorrections(text: string, limit = 25) {
  try {
    // Never holds up an analysis for long: past CORRECTIONS_WAIT_MS, connecting included,
    // it goes on without (the server opens the connection at startup, so it's usually
    // ready).
    return rank(await within(CORRECTIONS_WAIT_MS, approvedCorrections), text, limit);
  } catch (err) {
    // Read-only use: an unreachable database must not break every analysis.
    // Log it and go on without corrections.
    console.error("Could not read corrections; analysing without them.", err);
    return [];
  }
}

function rank(stored: Correction[], text: string, limit: number) {
  const all = stored.filter((c) => c.status === "approved" && !sameFood(c.original, c.corrected));
  const seen = new Map<string, Correction & { count: number }>();
  for (const c of all) {
    const key = `${sameName(c.original)}=>${sameName(c.corrected)}`;
    const prev = seen.get(key);
    // The newest entry is kept, names as written (US and UK spellings counted together).
    seen.set(key, { ...c, count: (prev?.count ?? 0) + 1 });
  }
  const q = words(text);
  const score = (c: Correction) => {
    let s = 0;
    for (const w of words(`${c.original} ${c.corrected} ${c.context}`)) if (q.has(w)) s++;
    return s;
  };
  return [...seen.values()]
    .sort(
      (a, b) => score(b) - score(a) || b.count - a.count || b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, limit);
}
