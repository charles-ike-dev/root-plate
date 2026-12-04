import type { Answers } from "@/lib/questions";
import { Questionnaire } from "@/components/Questionnaire";

/** The questions, with an apology first when the photo check got the meal wrong. */
export function QuestionsStep({
  answers,
  questionIndex,
  wrongDetection,
  preview,
  onProgress,
  onDone,
  onCancel,
}: {
  answers: Answers;
  questionIndex: number;
  /** The person said the photo check was wrong. */
  wrongDetection: boolean;
  preview: string | null;
  onProgress: (answers: Answers, index: number) => void;
  onDone: (answers: Answers) => void;
  onCancel: () => void;
}) {
  return (
    <Questionnaire
      initial={answers}
      initialStep={questionIndex}
      intro={
        wrongDetection ? (
          <div className="flex items-center gap-4 rounded-2xl bg-surface-2 p-3 text-small">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
            )}
            <p className="leading-relaxed">
              Sorry we got that wrong. Answer a few questions so we can describe your meal
              correctly. After review, your answers also help the app recognise this dish next time.
            </p>
          </div>
        ) : undefined
      }
      onProgress={onProgress}
      onCancel={onCancel}
      onDone={onDone}
    />
  );
}
