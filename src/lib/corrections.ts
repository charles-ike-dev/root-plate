import { promises as fs } from "fs";
import path from "path";

/**
 * MVP correction store: a JSON file on local disk.
 * Phase 2 replaces this with a Postgres `corrections` table.
 * Note: serverless hosts (e.g. Vercel) do not keep files between requests.
 */
export type Correction = {
  id: string;
  original: string;
  corrected: string;
  context: string; // the user's description, if any
  createdAt: string;
};

const FILE = path.join(process.cwd(), "data", "corrections.json");

export async function listCorrections(): Promise<Correction[]> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Correction[];
  } catch {
    return [];
  }
}

export async function addCorrection(
  c: Omit<Correction, "id" | "createdAt">,
): Promise<Correction> {
  const all = await listCorrections();
  const entry: Correction = {
    ...c,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  all.push(entry);
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(all, null, 2));
  return entry;
}

export async function deleteCorrection(id: string): Promise<boolean> {
  const all = await listCorrections();
  const next = all.filter((c) => c.id !== id);
  if (next.length === all.length) return false;
  await fs.writeFile(FILE, JSON.stringify(next, null, 2));
  return true;
}

const words = (s: string) =>
  new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));

/**
 * Pick the corrections most likely to help with this request:
 * keyword overlap with the description first, then the most recent.
 * Duplicate original -> corrected pairs are collapsed.
 */
export async function relevantCorrections(text: string, limit = 25) {
  const all = await listCorrections();
  const seen = new Map<string, Correction & { count: number }>();
  for (const c of all) {
    const key = `${c.original.toLowerCase()}=>${c.corrected.toLowerCase()}`;
    const prev = seen.get(key);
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
      (a, b) =>
        score(b) - score(a) ||
        b.count - a.count ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, limit);
}
