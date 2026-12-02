import { sendCorrections } from "@/lib/api-client";
import { correctionNoteFor, fixKey } from "@/lib/flow";
import { dispatchFlow, flowGeneration, getFlow } from "@/lib/flow-store";
import type { FixResult, NameFix } from "@/lib/schema";

/** Fixes being saved now, so a quick retry waits for the same save instead of resending. */
const pending = new Map<string, Promise<FixResult>>();

/**
 * Sends corrected names for review before a re-analysis, and says what to tell the
 * person about them. Saving is best effort: the re-analysis passes the names directly,
 * so a failed save must not block it. A fix is sent once: fixes saved in an earlier try
 * are skipped, and one still being saved is waited for. It isn't cancelled by Back, so a
 * save the server made is always recorded, but only into the flow it was sent from.
 */
export async function sendFixes(fixes: NameFix[], context: string) {
  const sentFrom = flowGeneration();
  const { savedFixes, sameFixes } = getFlow();
  const todo = fixes.filter(
    (f) => !savedFixes.includes(fixKey(f)) && !sameFixes.includes(fixKey(f)),
  );
  const fresh = todo.filter((f) => !pending.has(fixKey(f)));
  if (fresh.length) {
    const request = sendCorrections({ fixes: fresh, context }).then(
      (r) => r.results ?? fresh.map(() => (r.saved > 0 && !r.refused ? "saved" : "refused")),
      (err) => {
        console.warn("The correction was not saved for other users:", err);
        return fresh.map((): FixResult => "failed");
      },
    );
    fresh.forEach((f, i) => {
      const result = request.then((results) => results[i]);
      pending.set(fixKey(f), result);
      void result.finally(() => pending.delete(fixKey(f)));
    });
  }
  const results = await Promise.all(todo.map((f) => pending.get(fixKey(f)) ?? "failed"));
  const keys = (kind: FixResult) => todo.filter((_, i) => results[i] === kind).map(fixKey);
  // The same name twice: nothing to save or resend, and nothing to thank for.
  const saved = [...savedFixes, ...keys("saved")];
  const same = [...sameFixes, ...keys("same")];
  if (flowGeneration() === sentFrom) {
    dispatchFlow({ type: "fixes-sent", saved: keys("saved"), same: keys("same") });
  }
  return correctionNoteFor(fixes, saved, same);
}
