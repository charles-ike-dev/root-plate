import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { corrections } from "@/db/schema";

type Entry = {
  id?: unknown;
  original?: unknown;
  corrected?: unknown;
  context?: unknown;
  createdAt?: unknown;
  status?: unknown;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Moves the corrections from the old data/corrections.json into the database (ROO-22),
 * as they were: same id, date and status. Entries saved before the review step existed
 * have no status and were the owner's own, so they come in approved. Safe to run again:
 * an entry already there (same id, or the same names and date) is skipped, never doubled.
 */
export async function importCorrections(database: Db, entries: unknown[]) {
  let added = 0;
  let skipped = 0;
  let invalid = 0;
  for (const raw of entries) {
    const e = (raw ?? {}) as Entry;
    const createdAt = typeof e.createdAt === "string" ? new Date(e.createdAt) : null;
    if (
      typeof e.original !== "string" ||
      typeof e.corrected !== "string" ||
      !createdAt ||
      Number.isNaN(createdAt.getTime())
    ) {
      invalid++;
      continue;
    }
    const row = {
      ...(typeof e.id === "string" && UUID.test(e.id) ? { id: e.id } : {}),
      original: e.original,
      corrected: e.corrected,
      context: typeof e.context === "string" ? e.context : "",
      status: e.status === "pending" ? ("pending" as const) : ("approved" as const),
      createdAt,
    };
    // An entry without a usable id is the same one when its names and date match.
    const [same] = row.id
      ? []
      : await database
          .select({ id: corrections.id })
          .from(corrections)
          .where(
            and(
              eq(corrections.original, row.original),
              eq(corrections.corrected, row.corrected),
              eq(corrections.createdAt, createdAt),
            ),
          );
    if (same) {
      skipped++;
      continue;
    }
    const inserted = await database
      .insert(corrections)
      .values(row)
      .onConflictDoNothing()
      .returning({ id: corrections.id });
    if (inserted.length) added++;
    else skipped++;
  }
  return { added, skipped, invalid };
}
