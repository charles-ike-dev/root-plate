import { promises as fs } from "fs";
import path from "path";

/**
 * MVP correction store: a JSON file on local disk.
 * Phase 2 replaces this with a Postgres `corrections` table.
 * Note: serverless hosts (e.g. Vercel) do not keep files between requests.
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

/** Resolved on every call, not at import, so tests can point it at a temporary folder. */
const correctionsFile = () => path.join(process.cwd(), "data", "corrections.json");

/** Stop accepting new corrections when this many are waiting for review. */
const MAX_PENDING = 500;

/**
 * Reads every correction. A missing or empty file means there are none yet. A file
 * with content that isn't a JSON list is an error and is thrown: returning [] would
 * let the next save overwrite every saved correction.
 */
export async function listCorrections(): Promise<Correction[]> {
  let text: string;
  try {
    text = await fs.readFile(correctionsFile(), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  // Some Windows tools save files with a byte-order mark, which JSON.parse rejects.
  text = text.replace(/^\uFEFF/, "");
  if (!text.trim()) return [];
  const raw: unknown = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error("corrections.json does not hold a list.");
  // Corrections saved before the review step existed were the owner's own: keep them live.
  return (raw as Correction[]).map((c) => ({ ...c, status: c.status ?? "approved" }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Writes a temporary file, then renames it, so a crash mid-write can't leave a cut-off
 * file. On Windows the rename can fail for a moment while antivirus or the indexer
 * holds a file, so it is retried, and the temporary file is removed if it still fails.
 * If the process is killed between the write and the rename, a *.tmp file is left in
 * data/; it is harmless and can be deleted. (The database move in ROO-22 ends this.)
 */
async function save(all: Correction[]) {
  const file = correctionsFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(all, null, 2));
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const windowsLock =
        process.platform === "win32" && (code === "EPERM" || code === "EACCES" || code === "EBUSY");
      if (attempt < 5 && windowsLock) {
        await sleep(20 * 2 ** attempt);
        continue;
      }
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }
}

/**
 * Every change reads the whole file and writes it back, so changes run one at a time.
 * Otherwise two requests at once could each save their own copy and lose the other's.
 * (One server process only; the database move in ROO-22 replaces this.)
 */
let queue: Promise<unknown> = Promise.resolve();
function update<T>(change: (all: Correction[]) => Promise<T>): Promise<T> {
  const run = queue.then(async () => change(await listCorrections()));
  queue = run.catch(() => {});
  return run;
}

/** Saves a correction for review. Returns null when the review queue is full. */
export function addCorrection(
  c: Pick<Correction, "original" | "corrected" | "context">,
): Promise<Correction | null> {
  return update(async (all) => {
    if (all.filter((x) => x.status === "pending").length >= MAX_PENDING) return null;
    const entry: Correction = {
      ...c,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      status: "pending",
    };
    all.push(entry);
    await save(all);
    return entry;
  });
}

export function setCorrectionStatus(id: string, status: CorrectionStatus): Promise<boolean> {
  return update(async (all) => {
    const c = all.find((x) => x.id === id);
    if (!c) return false;
    c.status = status;
    await save(all);
    return true;
  });
}

export function deleteCorrection(id: string): Promise<boolean> {
  return update(async (all) => {
    const next = all.filter((c) => c.id !== id);
    if (next.length === all.length) return false;
    await save(next);
    return true;
  });
}

/**
 * US words as their UK ones (singular and plural), so a correction saved before the app
 * spoke UK English (ROO-10) still matches a meal described the UK way ("yogurt" and
 * "yoghurt"). Only words that mean one thing: not "soda" (soda bread) or "chips"/"fries"
 * (US chips are UK crisps).
 */
const UK_WORD = new Map(
  [
    ["yogurt", "yoghurt"],
    ["zucchini", "courgette"],
    ["eggplant", "aubergine"],
    ["cilantro", "coriander"],
    ["fiber", "fibre"],
    ["flavor", "flavour"],
    ["flavored", "flavoured"],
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
 * A name with each US word in its UK spelling, keeping a capital: "Zucchini and yogurt
 * dip" → "Courgette and yoghurt dip". Past corrections reach the AI this way, so a
 * correction saved before ROO-10 (or with a US word) gives a UK name.
 */
const ukName = (name: string) =>
  name.replace(/\p{L}+/gu, (w) => {
    const uk = UK_WORD.get(w.toLowerCase());
    if (!uk) return w;
    if (w.length > 1 && w === w.toUpperCase()) return uk.toUpperCase(); // GREEK YOGURT
    return w[0] === w[0].toUpperCase() ? uk[0].toUpperCase() + uk.slice(1) : uk;
  });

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
    return rank(await listCorrections(), text, limit);
  } catch (err) {
    // Read-only use: a damaged file or entry must not break every analysis.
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
    // The newest entry is kept (its date and context), with UK names for the AI.
    seen.set(key, {
      ...c,
      original: ukName(c.original),
      corrected: ukName(c.corrected),
      count: (prev?.count ?? 0) + 1,
    });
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
