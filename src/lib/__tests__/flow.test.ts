import { describe, expect, it } from "vitest";
import {
  canShow,
  correctionNoteFor,
  fixKey,
  flowReducer,
  initialFlow,
  type FlowState,
} from "@/lib/flow";
import type { Analysis, Detection } from "@/lib/schema";

const food: Detection = {
  isFood: true,
  foods: [{ name: "Harira", confidence: "high" }],
  description: "Soup.",
};
const notFood: Detection = { isFood: false, foods: [], description: "A cat." };
const analysis = { notFood: false, foods: [] } as unknown as Analysis;
const answers = { dish: { choices: [], other: "Harira" } };

const run = (...actions: Parameters<typeof flowReducer>[1][]) =>
  actions.reduce<FlowState>(flowReducer, initialFlow);

describe("flowReducer", () => {
  it("goes to confirm when the photo shows food, and stays on start when it doesn't", () => {
    expect(run({ type: "photo", photoId: "p1" }, { type: "detected", detection: food }).step).toBe(
      "confirm",
    );
    const none = run({ type: "photo", photoId: "p1" }, { type: "detected", detection: notFood });
    expect(none.step).toBe("start");
    expect(none.photoId).toBe("p1");
  });

  it("a new photo starts a new flow", () => {
    const s = run({ type: "answered", answers }, { type: "photo", photoId: "p1" });
    expect(s).toEqual({ ...initialFlow, photoId: "p1" });
  });

  it("builds the description from the answers on the way to review", () => {
    const s = run({ type: "start-questions" }, { type: "answered", answers });
    expect(s.step).toBe("review");
    expect(s.description).toContain("Dish name: harira.");
  });

  it("keeps question progress, and opens the questions at a chosen one", () => {
    const s = run({ type: "start-questions" }, { type: "progress", answers, index: 3 });
    expect(s).toMatchObject({ answers, questionIndex: 3, step: "questions" });
    expect(flowReducer(s, { type: "open-questions", at: 5 }).questionIndex).toBe(5);
    expect(flowReducer(s, { type: "open-questions" }).questionIndex).toBe(0);
  });

  it("start-questions drops an earlier photo and answers", () => {
    const s = run(
      { type: "photo", photoId: "p1" },
      { type: "detected", detection: notFood },
      { type: "start-questions" },
    );
    expect(s).toEqual({ ...initialFlow, step: "questions" });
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

  it("only goes to a step that has what it needs, otherwise to start", () => {
    expect(run({ type: "go", step: "result" }).step).toBe("start");
    expect(run({ type: "go", step: "review" }).step).toBe("start");
    expect(run({ type: "go", step: "questions" }).step).toBe("questions");
    const done = run(
      { type: "analysed", analysis, description: "", note: null },
      { type: "go", step: "start" },
    );
    expect(flowReducer(done, { type: "go", step: "result" }).step).toBe("result");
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
  it("needs a food detection for confirm", () => {
    expect(canShow("confirm", { ...initialFlow, detection: food })).toBe(true);
    expect(canShow("confirm", { ...initialFlow, detection: notFood })).toBe(false);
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
  });

  it("ignores fixes that only changed case, and says nothing when no real fix is left", () => {
    expect(correctionNoteFor([a, b], [fixKey(a)], [fixKey(b)])).toBe("saved");
    expect(correctionNoteFor([a], [], [fixKey(a)])).toBeNull();
  });
});
