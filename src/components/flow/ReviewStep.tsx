import { QUESTIONS, answerText, type Answers } from "@/lib/questions";
import { Button } from "@/components/Button";
import { Card } from "@/components/ui";
import { PencilIcon, SparkleIcon } from "@/components/icons";

/** "Here's what we understood": the answers, each one a way back to its question. */
export function ReviewStep({
  answers,
  onEdit,
  onAnalyze,
}: {
  answers: Answers;
  onEdit: (question: number) => void;
  onAnalyze: () => void;
}) {
  return (
    <Card className="animate-rise space-y-5">
      <div>
        <h2 className="text-h2">Here&apos;s what we understood</h2>
        <p className="mt-1 text-small text-muted">Tap any answer to change it.</p>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
        {QUESTIONS.map((q, i) => {
          const value = answerText(q, answers[q.id]);
          if (!value) return null;
          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => onEdit(i)}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2"
              >
                <span className="w-32 shrink-0 text-small text-muted sm:w-40">{q.label}</span>
                <span className="flex-1 text-small font-medium first-letter:uppercase">
                  {value}
                </span>
                <PencilIcon className="size-4 text-muted opacity-0 transition group-hover:opacity-100 max-sm:opacity-60" />
              </button>
            </li>
          );
        })}
      </ul>
      <Button data-main-action onClick={onAnalyze} icon={<SparkleIcon />} className="w-full">
        Analyze my meal
      </Button>
    </Card>
  );
}
