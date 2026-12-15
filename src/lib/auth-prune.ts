import { inArray, lt } from "drizzle-orm";
import { limited } from "@/db/limited";
import { sessions, verifications } from "@/db/schema";

/** Rows deleted per statement, so one prune never runs into the statement time limit. */
const BATCH = 5000;

/** One batch of expired sessions; the ids deleted. */
const sessionBatch = (now: Date) =>
  limited((tx) =>
    tx
      .delete(sessions)
      .where(
        inArray(
          sessions.id,
          tx
            .select({ id: sessions.id })
            .from(sessions)
            .where(lt(sessions.expiresAt, now))
            .limit(BATCH)
            // Rows another prune is deleting are skipped, never waited for.
            .for("update", { skipLocked: true }),
        ),
      )
      .returning({ id: sessions.id }),
  );

/** One batch of expired one-time values (email and reset links); the ids deleted. */
const verificationBatch = (now: Date) =>
  limited((tx) =>
    tx
      .delete(verifications)
      .where(
        inArray(
          verifications.id,
          tx
            .select({ id: verifications.id })
            .from(verifications)
            .where(lt(verifications.expiresAt, now))
            .limit(BATCH)
            .for("update", { skipLocked: true }),
        ),
      )
      .returning({ id: verifications.id }),
  );

/**
 * Deletes expired sessions and one-time values (email and reset links) of sign-in
 * (ROO-65 · 32). Better Auth deletes an expired session only when its cookie comes back,
 * so a browser that never returns would leave its row for good. In batches, taking turns
 * between the two tables (a backlog in one never holds up the other), and no batch starts
 * after `until` (a time): true when done, false when that came first. Throws when the
 * database fails. Hourly: /api/cron/prune, and the server's own timer.
 */
export async function pruneExpiredSignIns(until = Infinity): Promise<boolean> {
  const left = new Set([sessionBatch, verificationBatch]);
  // One batch of each first, even past the deadline (after another prune ran long): no
  // backlog is reported that a batch would have shown isn't there.
  const last = new Map<(now: Date) => Promise<unknown[]>, number>();
  let first = true;
  while (left.size) {
    for (const batch of left) {
      // Past the deadline, a short last batch most likely took the last ones (any it
      // skipped are another prune's to delete): only a full one means more is left.
      if (!first && Date.now() > until) {
        return ![...left].some((b) => (last.get(b) ?? 0) >= BATCH);
      }
      // Until a batch deletes nothing: another prune at once can make one come back short
      // (rows it holds are skipped) while expired rows remain.
      const gone = (await batch(new Date())).length;
      last.set(batch, gone);
      if (!gone) left.delete(batch);
    }
    first = false;
  }
  return true;
}
