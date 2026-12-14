import { inArray, lt } from "drizzle-orm";
import { limited } from "@/db/limited";
import { sessions, verifications } from "@/db/schema";

/** Rows deleted per statement, so one prune never runs into the statement time limit. */
const BATCH = 5000;

/**
 * Deletes expired sessions and one-time values (email and reset links) of sign-in
 * (ROO-65 · 32). Better Auth deletes an expired session only when its cookie comes back,
 * so a browser that never returns would leave its row for good. In batches, skipping rows
 * another prune holds: true when done, false if `until` (a time) came first. Throws when
 * the database fails. Hourly: /api/cron/prune, and the server's own timer.
 */
export async function pruneExpiredSignIns(until = Infinity): Promise<boolean> {
  const batches = [
    (now: Date) =>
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
                .for("update", { skipLocked: true }),
            ),
          )
          .returning({ id: sessions.id }),
      ),
    (now: Date) =>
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
      ),
  ];
  for (const batch of batches) {
    for (;;) {
      const gone = await batch(new Date());
      if (!gone.length) break;
      // Past the deadline, only a full batch means more is left.
      if (Date.now() > until) {
        if (gone.length >= BATCH) return false;
        break;
      }
    }
  }
  return true;
}
