import { Icon, type IconName } from "@/components/icons";
import { LandingBlock } from "@/components/landing/LandingBlock";
import { RESULTS_SHARING_READY } from "@/lib/site";

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "flame",
    title: "Calories as an honest range",
    text: "A photo can’t weigh your food, so we show a range instead of a number that only looks exact.",
  },
  {
    icon: "heart",
    title: "A health score you can read",
    text: "One score out of 10, with the good points and the things to watch written in plain words.",
  },
  {
    icon: "list",
    title: "Every food, broken down",
    // What the result shows: each food's portion and calories, the nutrients as the meal's
    // totals (Figma said each food had them all).
    text: "See each food on the plate with its portion and calories, and the meal’s protein, carbs, fat, fibre, sugar and salt.",
  },
  {
    icon: "utensils",
    title: "Do the ingredients go well together?",
    text: "Find out which combinations help your body and which ones work against each other.",
  },
  {
    icon: "sparkle",
    title: "What to pair it with",
    text: "Simple ideas for what to add to the meal, and what is better left off the table.",
  },
  {
    icon: "pencil",
    title: "Correct it in seconds",
    text: `Wrong food or portion? Fix it and the numbers update.${
      // Figma's last sentence, once results can be emailed and shared.
      RESULTS_SHARING_READY ? " Then email or share the results." : ""
    }`,
  },
];

/**
 * "Features" (Figma Features, ROO-115 · 56.2): six cards with icons from the shared set,
 * three to a row on desktop and one column on phones.
 */
export function Features() {
  return (
    <LandingBlock
      id="features"
      className="py-12 lg:py-22"
      innerClassName="flex flex-col items-center gap-7 lg:gap-12"
    >
      <div className="flex max-w-180 flex-col gap-2 text-center">
        <h2 id="features-title" className="text-h2 text-ink lg:text-h1">
          Everything a meal can tell you
        </h2>
        <p className="text-body text-muted">
          Clear answers, written for people and not for nutritionists.
        </p>
      </div>
      {/* Figma: 24px between cards in a row, 48px between the two rows. */}
      <ul className="grid w-full gap-3 lg:grid-cols-3 lg:gap-x-6 lg:gap-y-12">
        {FEATURES.map(({ icon, title, text }) => (
          <li
            key={title}
            className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-surface p-6 shadow-card"
          >
            <span className="grid size-11 place-items-center rounded-[14px] bg-brand-soft text-brand-strong">
              <Icon name={icon} className="size-5.5" />
            </span>
            <h3 className="text-h3 text-ink">{title}</h3>
            <p className="text-small text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </LandingBlock>
  );
}
