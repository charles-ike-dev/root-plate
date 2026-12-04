import { describe, expect, it } from "vitest";
import {
  canShow,
  correctionNoteFor,
  dishCorrection,
  previousStep,
  fixKey,
  flowReducer,
  initialFlow,
  type FlowState,
} from "@/lib/flow";
import { QUESTIONS, buildDescription, type Answers } from "@/lib/questions";
import type { Analysis, Detection } from "@/lib/schema";

const food: Detection = {
  isFood: true,
  foods: [{ name: "Harira", confidence: "high" }],
  description: "Soup.",
};
const notFood: Detection = { isFood: false, foods: [], description: "A cat." };
const analysis = { notFood: false, foods: [] } as unknown as Analysis;
// Every question answered, as "Review answers" requires; the dish is Harira.
const answers: Answers = Object.fromEntries(
  QUESTIONS.map((q) => [
    q.id,
    q.id === "dish"
      ? { choices: [], other: "Harira" }
      : { choices: q.options ? [q.options[0]] : [], other: q.options ? "" : "x" },
  ]),
);

const run = (...actions: Parameters<typeof flowReducer>[1][]) =>
  actions.reduce<FlowState>(flowReducer, initialFlow);

describe("flowReducer", () => {
  it("goes to confirm when the photo shows food, and stays on start when it doesn't", () => {
    expect(
      run({ type: "photo", id: "f1", photoId: "p1" }, { type: "detected", detection: food }).step,
    ).toBe("confirm");
    const none = run(
      { type: "photo", id: "f1", photoId: "p1" },
      { type: "detected", detection: notFood },
    );
    expect(none.step).toBe("start");
    expect(none.photoId).toBe("p1");
  });

  it("a new photo starts a new flow", () => {
    const s = run({ type: "answered", answers }, { type: "photo", id: "f1", photoId: "p1" });
    expect(s).toEqual({ ...initialFlow, id: "f1", photoId: "p1" });
  });

  it("builds the description from the answers on the way to review", () => {
    const s = run({ type: "start-questions", id: "f2" }, { type: "answered", answers });
    expect(s.step).toBe("review");
    expect(s.description).toContain("Dish name: harira.");
  });

  it("keeps question progress, and opens the questions at a chosen one", () => {
    const s = run({ type: "start-questions", id: "f2" }, { type: "progress", answers, index: 3 });
    expect(s).toMatchObject({ answers, questionIndex: 3, step: "questions" });
    expect(flowReducer(s, { type: "open-questions", at: 5 }).questionIndex).toBe(5);
    expect(flowReducer(s, { type: "open-questions" }).questionIndex).toBe(0);
  });

  it("start-questions drops an earlier photo and answers", () => {
    const s = run(
      { type: "photo", id: "f1", photoId: "p1" },
      { type: "detected", detection: notFood },
      { type: "start-questions", id: "f2" },
    );
    expect(s).toEqual({ ...initialFlow, id: "f2", step: "questions" });
  });

  it("stores the result with its description and note", () => {
    const s = run({ type: "analysed", analysis, description: "Soup.", note: "saved" });
    expect(s).toMatchObject({
      step: "result",
      analysis,
      description: "Soup.",
      correctionNote: "saved",
    });
    expect(flowReducer(s, { type: "clear-note" }).correctionNote).toBeNull();
  });

  it("adds sent fixes without repeats", () => {
    const s = run(
      { type: "fixes-sent", saved: ["a"], same: [] },
      { type: "fixes-sent", saved: ["a", "b"], same: ["c"] },
    );
    expect(s.savedFixes).toEqual(["a", "b"]);
    expect(s.sameFixes).toEqual(["c"]);
  });

  it("only goes to a step that has what it needs, otherwise to start or the questions", () => {
    expect(run({ type: "go", step: "result" }).step).toBe("start");
    expect(run({ type: "go", step: "confirm" }).step).toBe("start");
    expect(run({ type: "go", step: "review" }).step).toBe("start");
    expect(run({ type: "go", step: "questions" }).step).toBe("questions");
    const done = run(
      { type: "analysed", analysis, description: "", note: null },
      { type: "go", step: "start" },
    );
    expect(flowReducer(done, { type: "go", step: "result" }).step).toBe("result");
  });

  it("sends Back to the questions when a required answer was cleared on the way", () => {
    const meal = QUESTIONS.find((q) => !q.optional)!;
    const cleared = { ...answers, [meal.id]: { choices: [], other: "" } };
    const s = run({ type: "answered", answers }, { type: "progress", answers: cleared, index: 0 });
    expect(flowReducer(s, { type: "go", step: "review" }).step).toBe("questions");
  });

  it("a result is only shown while the answers still describe the same meal", () => {
    const made = (a: Answers) =>
      run(
        { type: "answered", answers: a },
        { type: "analysed", analysis, description: buildDescription(a), note: "saved" },
      );
    const shown = (s: FlowState) => flowReducer(s, { type: "go", step: "result" }).step;
    const done = made(answers);
    // Moving between questions without changing anything keeps the result.
    expect(shown(flowReducer(done, { type: "progress", answers, index: 2 }))).toBe("result");
    // An empty answer for a skipped question doesn't change the description either.
    const skipped = Object.fromEntries(Object.entries(answers).filter(([id]) => id !== "notes"));
    const blank = { ...skipped, notes: { choices: [], other: "" } };
    expect(shown(flowReducer(made(skipped), { type: "progress", answers: blank, index: 9 }))).toBe(
      "result",
    );
    // A changed answer makes it stale: Forward shows Review with the new answers.
    const dish = { ...answers, dish: { choices: [], other: "Pizza" } };
    const changed = flowReducer(done, { type: "progress", answers: dish, index: 1 });
    expect(shown(changed)).toBe("review");
    // Changing it back brings the result back, with no new analysis.
    expect(shown(flowReducer(changed, { type: "progress", answers, index: 1 }))).toBe("result");
  });

  it("a photo result stays shown with answers left from questions started earlier", () => {
    const s = run(
      { type: "photo", id: "f1", photoId: "p1" },
      { type: "detected", detection: food },
      { type: "open-questions" },
      { type: "progress", answers: { meal: { choices: ["Dinner"], other: "" } }, index: 1 },
      { type: "go", step: "confirm" },
      { type: "analysed", analysis, description: "Soup.", note: null },
    );
    expect(flowReducer(s, { type: "restore", state: s }).step).toBe("result");
  });

  it("the correction note is shown once: leaving the result clears it", () => {
    const s = run({ type: "analysed", analysis, description: "", note: "saved" });
    expect(flowReducer(s, { type: "go", step: "result" }).correctionNote).toBe("saved");
    const away = flowReducer(s, { type: "go", step: "start" });
    expect(flowReducer(away, { type: "go", step: "result" }).correctionNote).toBeNull();
  });

  it("a photo lost after a refresh leaves confirm for start, and keeps other steps", () => {
    const confirm = run(
      { type: "photo", id: "f1", photoId: "p1" },
      { type: "detected", detection: food },
    );
    expect(flowReducer(confirm, { type: "photo-lost" })).toMatchObject({
      photoId: null,
      step: "start",
    });
    const result = run(
      { type: "photo", id: "f1", photoId: "p1" },
      { type: "analysed", analysis, description: "", note: null },
    );
    expect(flowReducer(result, { type: "photo-lost" })).toMatchObject({
      photoId: null,
      step: "result",
    });
  });

  it("restores a saved flow, falling back to start when the step can't be shown", () => {
    const saved = { ...initialFlow, answers, step: "review" as const };
    expect(flowReducer(initialFlow, { type: "restore", state: saved }).step).toBe("review");
    const broken = { ...initialFlow, step: "result" as const };
    expect(flowReducer(initialFlow, { type: "restore", state: broken }).step).toBe("start");
  });

  it("reset clears everything", () => {
    expect(run({ type: "answered", answers }, { type: "reset" })).toBe(initialFlow);
  });
});

describe("canShow", () => {
  it("needs a food detection and its photo for confirm", () => {
    expect(canShow("confirm", { ...initialFlow, detection: food, photoId: "p1" })).toBe(true);
    expect(canShow("confirm", { ...initialFlow, detection: notFood, photoId: "p1" })).toBe(false);
    // The photo was lost after a refresh: Back can't return to confirming it.
    expect(canShow("confirm", { ...initialFlow, detection: food })).toBe(false);
  });
});

describe("previousStep", () => {
  it("goes back through the flow's steps", () => {
    expect(previousStep({ ...initialFlow, step: "review" })).toBe("questions");
    expect(previousStep({ ...initialFlow, step: "confirm" })).toBe("start");
    expect(previousStep({ ...initialFlow, step: "result" })).toBe("start");
  });

  it("goes from the questions to confirm only when there is a food photo to confirm", () => {
    const withPhoto = {
      ...initialFlow,
      step: "questions" as const,
      detection: food,
      photoId: "p1",
    };
    expect(previousStep(withPhoto)).toBe("confirm");
    expect(previousStep({ ...withPhoto, detection: notFood })).toBe("start");
    expect(previousStep({ ...initialFlow, step: "questions" })).toBe("start");
  });
});

describe("dishCorrection", () => {
  it("pairs the detected foods with the dish named in the questions", () => {
    const s = {
      ...initialFlow,
      detection: food,
      answers: { dish: { choices: [], other: " Lentil soup " } },
    };
    expect(dishCorrection(s)).toEqual({ original: "Harira", corrected: "Lentil soup" });
  });

  it("has nothing to send without a food detection, a dish, or a different name", () => {
    expect(
      dishCorrection({ ...initialFlow, answers: { dish: { choices: [], other: "Soup" } } }),
    ).toBeUndefined();
    expect(dishCorrection({ ...initialFlow, detection: food, answers: {} })).toBeUndefined();
    const same = {
      ...initialFlow,
      detection: food,
      answers: { dish: { choices: [], other: "harira" } },
    };
    expect(dishCorrection(same)).toBeUndefined();
  });
});

describe("correctionNoteFor", () => {
  const a = { original: "Tomato soup", corrected: "Harira" };
  const b = { original: "Bread", corrected: "Msemen" };

  it("keys ignore case and spaces at the ends", () => {
    expect(fixKey({ original: " Tomato Soup ", corrected: "harira " })).toBe(fixKey(a));
  });

  it("says saved, partly saved or not saved for the real fixes", () => {
    expect(correctionNoteFor([a, b], [fixKey(a), fixKey(b)], [])).toBe("saved");
    expect(correctionNoteFor([a, b], [fixKey(a)], [])).toBe("partly-saved");
    expect(correctionNoteFor([a, b], [], [])).toBe("not-saved");
    // A rename with no letter or digit (an emoji) is said first: it was kept out (ROO-135).
    expect(correctionNoteFor([], [], [], 1)).toBe("unusable");
    expect(correctionNoteFor([a], [fixKey(a)], [], 1)).toBe("unusable+saved");
    expect(correctionNoteFor([a], [], [], 1)).toBe("unusable+not-saved");
  });

  it("ignores fixes that only changed case, and says nothing when no real fix is left", () => {
    expect(correctionNoteFor([a, b], [fixKey(a)], [fixKey(b)])).toBe("saved");
    expect(correctionNoteFor([a], [], [fixKey(a)])).toBeNull();
  });
});
