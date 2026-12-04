import type { CorrectionNote } from "@/lib/flow";
import type { Analysis, NameFix } from "@/lib/schema";
import { Button } from "@/components/Button";
import { ResultCard } from "@/components/results/ResultCard";
import { CameraIcon } from "@/components/icons";

const UNUSABLE =
  "A food's name needs letters or numbers, so we kept our name where yours had none.";

const SAVE_NOTES = {
  saved: "Thanks. Your corrected names were sent for review, so the app can learn these foods.",
  "partly-saved":
    "We used your names for this meal. Some were sent for review, but the rest couldn't be sent right now.",
  "not-saved": "We used your names for this meal, but couldn't send them for review right now.",
};

/** The note's text: an unusable name first, then how saving the others went. */
const noteText = (note: CorrectionNote) => {
  if (note === "unusable") return UNUSABLE;
  if (note.startsWith("unusable+")) {
    return `${UNUSABLE} ${SAVE_NOTES[note.slice("unusable+".length) as keyof typeof SAVE_NOTES]}`;
  }
  return SAVE_NOTES[note as keyof typeof SAVE_NOTES];
};

// Each analysis object gets a number the first time it is shown (a re-analysis with
// the same food names is still a new result).
const analysisKeys = new WeakMap<Analysis, number>();
let lastKey = 0;
function analysisKey(analysis: Analysis) {
  let key = analysisKeys.get(analysis);
  if (key === undefined) analysisKeys.set(analysis, (key = ++lastKey));
  return key;
}

/** The results, what happened to any corrected names, and a way to start again. */
export function ResultStep({
  analysis,
  note,
  preview,
  busy,
  onCorrect,
  onAgain,
}: {
  analysis: Analysis;
  note: CorrectionNote | null;
  preview: string | null;
  busy: boolean;
  onCorrect: (fixes: NameFix[]) => void;
  onAgain: () => void;
}) {
  return (
    <>
      {note && (
        <p
          role="status"
          className={`animate-rise rounded-2xl p-4 text-small leading-relaxed ${
            note === "saved" ? "bg-good-soft" : "bg-warn-soft"
          }`}
        >
          {noteText(note)}
        </p>
      )}
      <ResultCard
        // A new card for each analysis, so edits and portions never carry over to it.
        key={analysisKey(analysis)}
        analysis={analysis}
        photo={preview}
        busy={busy}
        onCorrect={onCorrect}
      />
      <Button
        variant="secondary"
        onClick={onAgain}
        disabled={busy}
        icon={<CameraIcon />}
        className="w-full"
      >
        Analyse another meal
      </Button>
    </>
  );
}
