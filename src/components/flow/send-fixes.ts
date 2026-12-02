import { isAbort, sendCorrections } from "@/lib/api-client";
import { correctionNoteFor, fixKey } from "@/lib/flow";
import { dispatchFlow, getFlow } from "@/lib/flow-store";
import type { NameFix } from "@/lib/schema";

/**
 * Sends corrected names for review before a re-analysis, and says what to tell the
 * person about them. Saving is best effort: the re-analysis passes the names directly,
 * so a failed save must not block it. Fixes saved in an earlier try (say the analysis
 * failed) aren't sent twice. Only a cancel (Back) stops it.
 */
export async function sendFixes(fixes: NameFix[], context: string, signal: AbortSignal) {
  let { savedFixes: saved, sameFixes: same } = getFlow();
  const unsaved = fixes.filter((f) => !saved.includes(fixKey(f)) && !same.includes(fixKey(f)));
  if (unsaved.length) {
    try {
      const r = await sendCorrections({ fixes: unsaved, context }, signal);
      const results =
        r.results ?? unsaved.map(() => (r.saved > 0 && !r.refused ? "saved" : "refused"));
      const keys = (kind: string) => unsaved.filter((_, i) => results[i] === kind).map(fixKey);
      saved = [...saved, ...keys("saved")];
      // The same name twice: nothing to save or resend, and nothing to thank for.
      same = [...same, ...keys("same")];
      dispatchFlow({ type: "fixes-sent", saved: keys("saved"), same: keys("same") });
    } catch (err) {
      if (isAbort(err)) throw err;
      console.warn("The correction was not saved for other users:", err);
    }
  }
  return correctionNoteFor(fixes, saved, same);
}
