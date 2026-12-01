import { describe, expect, it } from "vitest";
import {
  NONE,
  QUESTIONS,
  answerText,
  buildDescription,
  emptyAnswer,
  hasFoodInfo,
  isAnswered,
  type Answers,
} from "@/lib/questions";

const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;

describe("buildDescription", () => {
  it("builds one labelled line per answered question, in question order", () => {
    const answers: Answers = {
      protein: { choices: ["Chicken", "Eggs"], other: "" },
      meal: { choices: ["Dinner"], other: "" },
      dish: { choices: [], other: "Chicken tagine" },
    };
    expect(buildDescription(answers)).toBe(
      "Meal: dinner.\nDish name: chicken tagine.\nProtein: chicken, eggs.",
    );
  });

  it("adds the free-text 'Other' answer after the chosen options", () => {
    const answers: Answers = { protein: { choices: ["Beef"], other: "  duck  " } };
    expect(buildDescription(answers)).toBe("Protein: beef, duck.");
  });

  it("leaves out unanswered and empty questions", () => {
    const answers: Answers = {
      meal: { choices: ["Lunch"], other: "" },
      notes: emptyAnswer(),
      drink: { choices: [], other: "   " },
    };
    expect(buildDescription(answers)).toBe("Meal: lunch.");
  });

  it("keeps the 'None' option in the description, so the AI knows there was none", () => {
    const answers: Answers = { starch: { choices: [NONE], other: "" } };
    expect(buildDescription(answers)).toBe("Starches and grains: none.");
  });

  it("returns an empty string when nothing is answered", () => {
    expect(buildDescription({})).toBe("");
  });
});

describe("answerText", () => {
  it("returns null for a missing or empty answer", () => {
    expect(answerText(q("protein"), undefined)).toBeNull();
    expect(answerText(q("protein"), emptyAnswer())).toBeNull();
  });
});

describe("hasFoodInfo", () => {
  it("is false when only the meal type is answered", () => {
    expect(hasFoodInfo({ meal: { choices: ["Dinner"], other: "" } })).toBe(false);
  });

  it("does not count 'None' as food information", () => {
    expect(
      hasFoodInfo({
        protein: { choices: [NONE], other: "" },
        starch: { choices: [NONE], other: "" },
      }),
    ).toBe(false);
  });

  it("is true for a real choice, a dish name or a note", () => {
    expect(hasFoodInfo({ protein: { choices: ["Fish or seafood"], other: "" } })).toBe(true);
    expect(hasFoodInfo({ dish: { choices: [], other: "harira" } })).toBe(true);
    expect(hasFoodInfo({ notes: { choices: [], other: "extra sugar" } })).toBe(true);
  });
});

describe("isAnswered", () => {
  it("treats optional questions as answered", () => {
    expect(isAnswered(q("dish"), undefined)).toBe(true);
  });

  it("needs a choice or text for required questions", () => {
    expect(isAnswered(q("meal"), undefined)).toBe(false);
    expect(isAnswered(q("meal"), emptyAnswer())).toBe(false);
    expect(isAnswered(q("meal"), { choices: ["Snack"], other: "" })).toBe(true);
    expect(isAnswered(q("portion"), { choices: [], other: "300 g" })).toBe(true);
  });
});
