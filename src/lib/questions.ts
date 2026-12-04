/**
 * The guided questions that build a meal description when there is no photo,
 * or when the user says the photo detection is wrong.
 * Edit this list to change the questions; the description is built from it.
 */
export type Question = {
  id: string;
  prompt: string;
  /** Label used in the built description */
  label: string;
  kind: "single" | "multi" | "text";
  options?: string[];
  /** Show a free-text "Other" field for answers not in the list */
  allowOther?: boolean;
  optional?: boolean;
  placeholder?: string;
};

export const NONE = "None";

export const QUESTIONS: Question[] = [
  {
    id: "meal",
    prompt: "What kind of meal is this?",
    label: "Meal",
    kind: "single",
    options: ["Breakfast", "Lunch", "Dinner", "Snack", "Dessert", "Drink only"],
  },
  {
    id: "dish",
    prompt: "What is the dish called?",
    label: "Dish name",
    kind: "text",
    optional: true,
    placeholder: "e.g. chicken tagine, caesar salad. Skip if you don't know.",
  },
  {
    id: "protein",
    prompt: "Which proteins are in it?",
    label: "Protein",
    kind: "multi",
    options: [
      "Chicken",
      "Beef",
      "Lamb",
      "Fish or seafood",
      "Eggs",
      "Beans or lentils",
      "Tofu",
      "Cheese or yoghurt",
      NONE,
    ],
    allowOther: true,
  },
  {
    id: "starch",
    prompt: "Which starches or grains?",
    label: "Starches and grains",
    kind: "multi",
    options: [
      "Rice",
      "Bread",
      "Pasta or noodles",
      "Potatoes or chips",
      "Couscous",
      "Oats or cereal",
      NONE,
    ],
    allowOther: true,
  },
  {
    id: "produce",
    prompt: "Which vegetables or fruit?",
    label: "Vegetables and fruit",
    kind: "multi",
    options: [
      "Leafy greens",
      "Tomatoes",
      "Onions or peppers",
      "Carrots",
      "Mixed vegetables",
      "Fruit",
      NONE,
    ],
    allowOther: true,
  },
  {
    id: "cooking",
    prompt: "How was it cooked?",
    label: "Cooking method",
    kind: "multi",
    options: [
      "Pan-fried",
      "Deep-fried",
      "Grilled",
      "Baked or roasted",
      "Boiled or steamed",
      "Stewed",
      "Raw",
      "Not sure",
    ],
  },
  {
    id: "extras",
    prompt: "Any sauces, fats or sweeteners?",
    label: "Sauces and extras",
    kind: "multi",
    options: [
      "Olive oil",
      "Butter",
      "Cream sauce",
      "Tomato sauce",
      "Mayonnaise or dressing",
      "Melted cheese",
      "Sugar, honey or syrup",
      NONE,
    ],
    allowOther: true,
  },
  {
    id: "portion",
    prompt: "How big was the portion?",
    label: "Portion",
    kind: "single",
    options: ["Small", "Medium", "Large", "Very large"],
    allowOther: true,
    placeholder: "Exact amount, e.g. 2 slices, 300 g (optional)",
  },
  {
    id: "drink",
    prompt: "Did you have a drink with it?",
    label: "Drink",
    kind: "multi",
    options: ["Water", "Tea", "Coffee", "Juice", "Fizzy drink", "Milk", NONE],
    allowOther: true,
  },
  {
    id: "notes",
    prompt: "Anything else we should know?",
    label: "Other details",
    kind: "text",
    optional: true,
    placeholder: "e.g. extra sugar in the tea, skin removed from the chicken",
  },
];

export type Answer = { choices: string[]; other: string };
export type Answers = Record<string, Answer>;

export const emptyAnswer = (): Answer => ({ choices: [], other: "" });

export function isAnswered(q: Question, a: Answer | undefined): boolean {
  if (q.optional) return true;
  if (!a) return false;
  if (q.kind === "text") return a.other.trim().length > 0;
  return a.choices.length > 0 || a.other.trim().length > 0;
}

export function answerText(q: Question, a: Answer | undefined): string | null {
  if (!a) return null;
  const parts = [...a.choices];
  if (a.other.trim()) parts.push(a.other.trim());
  if (!parts.length) return null;
  return parts.join(", ").toLowerCase();
}

/** Turns answers into the plain description Claude analyzes. */
export function buildDescription(answers: Answers): string {
  return QUESTIONS.map((q) => {
    const t = answerText(q, answers[q.id]);
    return t ? `${q.label}: ${t}.` : null;
  })
    .filter(Boolean)
    .join("\n");
}

/** At least something to analyze beyond the meal type. */
export function hasFoodInfo(answers: Answers): boolean {
  return ["dish", "protein", "starch", "produce", "extras", "drink", "notes"].some((id) => {
    const a = answers[id];
    if (!a) return false;
    return a.choices.some((c) => c !== NONE) || a.other.trim().length > 0;
  });
}
