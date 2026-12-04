import { sendCorrections } from "@/lib/api-client";
import { correctionNoteFor, fixKey } from "@/lib/flow";
import { dispatchFlow, getFlow } from "@/lib/flow-store";
// From text-clean, not schema: schema loads Zod, which the browser mustn't (its CSP).
import { cleanFoodName } from "@/lib/text-clean";
import type { FixResult, NameFix } from "@/lib/schema";

/**
 * Fixes being saved now, by meal and fix, so a retry for the same meal waits for the
 * same save instead of resending (another meal sends its own).
 */
const pending = new Map<string, Promise<FixResult>>();
/** How long a re-analysis waits for the save before going ahead without it. */
const SAVE_WAIT_MS = 10_000;

const waitAtMost = <T>(promise: Promise<T>, ms: number, fallback: T) =>
  Promise.race([promise, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/**
 * Sends corrected names for review before a re-analysis, and says what to tell the
 * person about them. Saving is best effort: the re-analysis passes the names directly,
 * so a slow or failed save must not block it. A fix is sent once: fixes saved in an
 * earlier try are skipped, and one still being saved is waited for again. The request
 * is never cut off (not by Back, not by the wait), so a save the server made is always
 * recorded when it lands, but only into the meal it was sent from.
 */
export async function sendFixes(allFixes: NameFix[], context: string) {
  const { id: sentFrom, savedFixes, sameFixes } = getFlow();
  // A name with no letter or digit left once cleaned (only emoji or symbols) can't be a
  // food's name: it isn't sent, and the note says so (the re-analysis leaves it out too).
  const fixes = allFixes.filter(
    (f) => cleanFoodName(f.original, 120) && cleanFoodName(f.corrected),
  );
  const unusable = allFixes.length - fixes.length;
  const todo = fixes.filter(
    (f) => !savedFixes.includes(fixKey(f)) && !sameFixes.includes(fixKey(f)),
  );
  const key = (f: NameFix) => `${sentFrom}|${fixKey(f)}`;
  // Each fix once, even if two foods with the same name got the same new name.
  const fresh = todo.filter(
    (f, i) => !pending.has(key(f)) && todo.findIndex((g) => key(g) === key(f)) === i,
  );
  if (fresh.length) {
    const request = sendCorrections({ fixes: fresh, context }).then(
      (r) => r.results ?? fresh.map(() => (r.saved > 0 && !r.refused ? "saved" : "refused")),
      (err) => {
        console.warn("The correction was not saved for other users:", err);
        return fresh.map((): FixResult => "failed");
      },
    );
    // Recorded when the reply lands, even after the re-analysis stopped waiting for it.
    // (Registered first, so it runs before the pending entries below are removed.)
    void request.then((results) => {
      if (getFlow().id !== sentFrom) return;
      const keys = (kind: FixResult) => fresh.filter((_, i) => results[i] === kind).map(fixKey);
      dispatchFlow({ type: "fixes-sent", saved: keys("saved"), same: keys("same") });
    });
    fresh.forEach((f, i) => {
      const result = request.then((results) => results[i]);
      pending.set(key(f), result);
      void result.finally(() => pending.delete(key(f)));
    });
  }
  // A save still running when the wait ends counts as not sent (for the note only).
  const results = await Promise.all(
    todo.map((f) =>
      waitAtMost(
        pending.get(key(f)) ?? Promise.resolve<FixResult>("failed"),
        SAVE_WAIT_MS,
        "failed",
      ),
    ),
  );
  const keys = (kind: FixResult) => todo.filter((_, i) => results[i] === kind).map(fixKey);
  // The same name twice: nothing to save or resend, and nothing to thank for.
  const saved = [...savedFixes, ...keys("saved")];
  const same = [...sameFixes, ...keys("same")];
  return correctionNoteFor(fixes, saved, same, unusable);
}
