import { afterEach, describe, expect, it, vi } from "vitest";
import { initialFlow, stepFromPath, type FlowState } from "@/lib/flow";
import { flowForUrl } from "@/lib/flow-store";
import type { Analysis } from "@/lib/schema";

/** Puts the browser at a path, with a history entry of ours (or none). */
function at(path: string, entry?: { step: string; index: number; flow: string | null }) {
  vi.stubGlobal("location", { pathname: path, search: "", hash: "" });
  vi.stubGlobal("history", { state: entry ? { rootplate: entry } : null });
}

const result: FlowState = {
  ...initialFlow,
  id: "m1",
  photoId: "p1",
  step: "result",
  analysis: { notFood: false, foods: [] } as unknown as Analysis,
};

afterEach(() => vi.unstubAllGlobals());

describe("stepFromPath", () => {
  it("maps each step's URL, with or without a trailing slash", () => {
    expect(stepFromPath("/")).toBe("start");
    expect(stepFromPath("/analyse/result")).toBe("result");
    expect(stepFromPath("/analyse/review/")).toBe("review");
  });

  it("is null outside the flow", () => {
    expect(stepFromPath("/admin/corrections")).toBeNull();
    expect(stepFromPath("/analyse")).toBeNull();
  });
});

describe("flowForUrl", () => {
  it("shows the step the URL asks for, if the meal can show it", () => {
    at("/analyse/result");
    expect(flowForUrl(result).step).toBe("result");
    at("/analyse/review");
    expect(flowForUrl(result).step).toBe("start");
  });

  it("shows the start for an entry of another meal", () => {
    at("/analyse/result", { step: "result", index: 2, flow: "other" });
    expect(flowForUrl(result).step).toBe("start");
  });

  it("keeps the step of entries written before steps had URLs (all at /)", () => {
    at("/", { step: "result", index: 2, flow: "m1" });
    expect(flowForUrl(result).step).toBe("result");
  });

  it("opens the questions anew as a new meal only when no meal is in progress", () => {
    at("/analyse/questions");
    const fresh = flowForUrl(null);
    expect(fresh.step).toBe("questions");
    expect(fresh.id).toEqual(expect.any(String));
    // With a meal in progress: the start, the meal kept (for Back).
    const kept = flowForUrl(result);
    expect(kept).toMatchObject({ step: "start", id: "m1", photoId: "p1" });
  });

  it("opens the questions anew without a not-food photo left from an earlier try", () => {
    at("/analyse/questions");
    const notFood = {
      ...initialFlow,
      id: "m3",
      photoId: "p3",
      detection: { isFood: false, foods: [], description: "A cat." },
    };
    const fresh = flowForUrl(notFood);
    expect(fresh).toMatchObject({ step: "questions", photoId: null, detection: null });
    expect(fresh.id).not.toBe("m3");
  });

  it("returns to a meal that was itself in the questions", () => {
    at("/analyse/questions");
    const answering = { ...initialFlow, id: "m2", step: "questions" as const, questionIndex: 3 };
    expect(flowForUrl(answering)).toMatchObject({ step: "questions", id: "m2", questionIndex: 3 });
  });
});
