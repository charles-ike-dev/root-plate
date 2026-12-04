import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { corrections } from "@/db/schema";
import type { CorrectionStatus } from "@/lib/corrections";
import { cleanFoodName, stripControlButLines } from "@/lib/schema";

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
 * have no status and were the owner's own, so they come in approved. An entry already
 * there (same id, or the same names and date) is skipped, never doubled; an id another
 * correction already has is counted as a clash; one deleted since would come back, so the
 * script runs once per database.
 */
export async function importCorrections(database: Db, entries: unknown[]) {
  let added = 0;
  let skipped = 0;
  let invalid = 0;
  let clashes = 0;
  for (const raw of entries) {
    const e = (raw ?? {}) as Entry;
    const createdAt = typeof e.createdAt === "string" ? new Date(e.createdAt) : null;
    // No status: from before the review step, the owner's own, so approved. Any other
    // value than the two is damage, never approved unseen.
    const status: CorrectionStatus | null =
      e.status == null // missing or null, as the old store read both
        ? "approved"
        : e.status === "pending" || e.status === "approved"
          ? e.status
          : null;
    // Cleaned as when a correction is sent (ROO-135: food-name characters, cut to length;
    // Postgres refuses a NUL). A name left empty counts as unreadable.
    const original = typeof e.original === "string" ? cleanFoodName(e.original, 120) : "";
    const corrected = typeof e.corrected === "string" ? cleanFoodName(e.corrected) : "";
    if (!original || !corrected || !status || !createdAt || Number.isNaN(createdAt.getTime())) {
      invalid++;
      continue;
    }
    const row = {
      ...(typeof e.id === "string" && UUID.test(e.id) ? { id: e.id } : {}),
      original,
      corrected,
      context: typeof e.context === "string" ? stripControlButLines(e.context) : "",
      status,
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
    if (inserted.length) {
      added++;
      continue;
    }
    // Its id is taken: the same correction (already there), or another one with that id
    // (a hand-edited or merged file), which is reported rather than called a duplicate.
    const [existing] = row.id
      ? await database.select().from(corrections).where(eq(corrections.id, row.id))
      : [];
    const unchanged =
      existing &&
      existing.original === row.original &&
      existing.corrected === row.corrected &&
      existing.createdAt.getTime() === createdAt.getTime();
    if (unchanged) skipped++;
    else clashes++;
  }
  return { added, skipped, invalid, clashes };
}
