/** The questionnaire's progress: "Question 2 of 10", Start over, and the bar. */
export function QuestionProgress({
  step,
  total,
  countId,
  onCancel,
}: {
  step: number;
  total: number;
  /** The count's id: the question heading is described by it (see Questionnaire). */
  countId: string;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-small">
        <span id={countId} className="font-medium text-muted">
          Question <span className="text-ink">{step + 1}</span> of {total}
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Start over
        </button>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label="Questionnaire progress"
        // From 0, so question 1 of 10 reads as 10%, as the bar shows.
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={step + 1}
      >
        <div
          className="h-full rounded-full bg-brand transition-all duration-500"
          style={{ width: `${((step + 1) / total) * 100}%` }}
        />
      </div>
    </div>
  );
}
