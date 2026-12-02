import type { CorrectionNote } from "@/lib/flow";
import type { Analysis, NameFix } from "@/lib/schema";
import { Button } from "@/components/Button";
import { ResultCard } from "@/components/results/ResultCard";
import { CameraIcon } from "@/components/icons";

const NOTES: Record<CorrectionNote, string> = {
  saved: "Thanks. Your corrected names were sent for review, so the app can learn these foods.",
  "partly-saved":
    "We used your names for this meal. Some were sent for review, but the rest couldn't be sent right now.",
  "not-saved": "We used your names for this meal, but couldn't send them for review right now.",
};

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
          {NOTES[note]}
        </p>
      )}
      <ResultCard
        key={JSON.stringify(analysis.foods.map((f) => f.name))}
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
        Analyze another meal
      </Button>
    </>
  );
}
