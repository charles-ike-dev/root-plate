import { Icon } from "@/components/icons";
import { ESTIMATES_NOTE } from "@/components/landing/AboutEstimates";
import { LandingBlock } from "@/components/landing/LandingBlock";
import { PLANS } from "@/lib/billing";
import { accountAnswer } from "@/lib/plans";
import { MEALS_HISTORY_READY, SIGN_UP_READY } from "@/lib/site";

/**
 * The questions and their answers (Figma FAQ, ROO-117 · 56.4). Every answer says what
 * the app does today: accounts and My meals are described only once they exist (the
 * flags in lib/site.ts), and the photo answer is the privacy policy's (guest photos are
 * never kept: GUEST_PHOTO_RETENTION_HOURS), not Figma's placeholder.
 */
export function faqItems(accounts = SIGN_UP_READY, history = MEALS_HISTORY_READY) {
  return [
    {
      question: "How accurate are the calories?",
      answer:
        "They are estimates. Calories from a photo can be off by 20 to 40 per cent, which is why we always show a range. Correcting a food’s name or portion makes the estimate fit your meal better.",
    },
    {
      question: "Do I need an account?",
      answer: accountAnswer(accounts),
    },
    {
      question: "Is Rootplate medical advice?",
      // The in-app disclaimer's points, in the landing page's words (AboutEstimates).
      answer: `No. ${ESTIMATES_NOTE}`,
    },
    {
      question: "What happens to my photos?",
      answer: [
        "Your photo is sent to our AI provider so the meal can be analysed.",
        // The privacy policy's account of a photo nobody saves (src/content/legal).
        `${accounts && history ? "Without an account, we" : "We"} don’t keep it after the analysis: your browser keeps a copy until you start another meal, or until you open Rootplate again a day or more later.`,
        ...(accounts && history
          ? [
              // As the privacy policy says: the Free plan's history limit removes old meals too.
              `With an account, it is saved with the meal in My meals until you delete it${
                PLANS.free.historyLimit === null
                  ? ""
                  : `, or the Free plan’s limit of ${PLANS.free.historyLimit} meals removes it`
              }.`,
            ]
          : []),
      ].join(" "),
    },
  ];
}

/**
 * "FAQ" (Figma FAQ, ROO-117 · 56.4): each question a native disclosure (`<details>`), so
 * it opens and closes with a click, Enter or Space, and screen readers announce it as
 * expanded or collapsed, with no script. Open at first, as the frames show them.
 */
export function Faq() {
  return (
    <LandingBlock
      id="faq"
      className="border-y border-line bg-surface py-12 lg:py-22"
      innerClassName="flex flex-col items-center gap-7 lg:gap-12"
    >
      <h2 id="faq-title" className="text-center text-h2 text-ink lg:text-h1">
        Questions people ask
      </h2>
      <div className="flex w-full max-w-200 flex-col gap-3">
        {faqItems().map(({ question, answer }) => (
          <details
            key={question}
            open
            className="group rounded-2xl border border-line bg-bg px-5 py-4"
          >
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{question}</span>
              <Icon name="minus" className="hidden size-4.5 shrink-0 group-open:block" />
              <Icon name="plus" className="size-4.5 shrink-0 group-open:hidden" />
            </summary>
            <p className="mt-2 text-small text-muted">{answer}</p>
          </details>
        ))}
      </div>
    </LandingBlock>
  );
}
