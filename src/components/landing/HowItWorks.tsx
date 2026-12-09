import { LandingBlock } from "@/components/landing/LandingBlock";
import { QUESTIONS } from "@/lib/questions";

const STEPS = [
  {
    title: "Snap a photo",
    // The count from the questionnaire itself, as the start screen says it.
    text: `Take a picture of your meal, or answer ${QUESTIONS.length} quick questions if you have no photo.`,
  },
  {
    title: "Confirm what’s on the plate",
    text: "We show what we found. You fix anything we got wrong.",
  },
  {
    title: "Get your results",
    text: "Calories, a health score, and what goes well with your meal.",
  },
];

/**
 * "How it works" (Figma How it works, ROO-115 · 56.2): the three steps of an analysis, in
 * a row on desktop and stacked on phones, on a white band.
 */
export function HowItWorks() {
  return (
    <LandingBlock
      id="how-it-works"
      className="border-y border-line bg-surface py-12 lg:py-22"
      innerClassName="flex flex-col items-center gap-7 lg:gap-12"
    >
      <h2 id="how-it-works-title" className="text-center text-h2 text-ink lg:text-h1">
        From plate to answers in three steps
      </h2>
      <ol className="flex w-full flex-col gap-3 lg:flex-row lg:gap-6">
        {STEPS.map(({ title, text }, i) => (
          <li key={title} className="flex flex-1 flex-col items-start gap-2.5 p-4 lg:p-0">
            <span
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-full bg-brand-soft text-label text-brand-strong"
            >
              {i + 1}
            </span>
            <h3 className="text-h3 text-ink">{title}</h3>
            <p className="text-body text-muted">{text}</p>
          </li>
        ))}
      </ol>
    </LandingBlock>
  );
}
