import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { z } from "zod";
import { FLOW_VERSION, loadFlow, saveFlow } from "@/lib/flow-storage";
import { AnalysisSchema, DetectionSchema } from "@/lib/schema";
import { QUESTIONS } from "@/lib/questions";
import {
  CORRECTION_NOTES,
  STEPS,
  initialFlow,
  type CorrectionNote,
  type FlowState,
} from "@/lib/flow";

/**
 * FlowState as a schema, for the version fingerprint. `satisfies` makes the type check
 * fail when FlowState changes and this doesn't, so the fingerprint follows the type.
 */
const FlowStateShape = z.object({
  step: z.enum(STEPS),
  id: z.string().nullable(),
  photoId: z.string().nullable(),
  detection: DetectionSchema.nullable(),
  answers: z.record(z.string(), z.object({ choices: z.array(z.string()), other: z.string() })),
  questionIndex: z.number(),
  description: z.string(),
  analysis: AnalysisSchema.nullable(),
  resultAnswers: z.string(),
  correctionNote: z.enum(CORRECTION_NOTES as [CorrectionNote, ...CorrectionNote[]]).nullable(),
  savedFixes: z.array(z.string()),
  sameFixes: z.array(z.string()),
}) satisfies z.ZodType<FlowState>;

function fakeSessionStorage() {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  });
  return items;
}

describe("flow storage", () => {
  let items: Map<string, string>;
  beforeEach(() => {
    vi.unstubAllGlobals();
    items = fakeSessionStorage();
  });

  it("keeps a flow across a reload", () => {
    const flow = {
      ...initialFlow,
      step: "review" as const,
      answers: { meal: { choices: ["Dinner"], other: "" } },
    };
    saveFlow(flow);
    expect(loadFlow()).toEqual(flow);
  });

  it("doesn't keep the correction note, which is shown once", () => {
    saveFlow({ ...initialFlow, step: "questions", correctionNote: "saved" });
    expect(loadFlow()?.correctionNote).toBeNull();
  });

  it("removes the saved flow after a reset", () => {
    saveFlow({ ...initialFlow, step: "questions" });
    saveFlow(initialFlow);
    expect(items.size).toBe(0);
    expect(loadFlow()).toBeNull();
  });

  it("ignores a flow saved by another version, an unknown step or broken JSON", () => {
    items.set("rootplate.flow", JSON.stringify({ v: 0, state: initialFlow }));
    expect(loadFlow()).toBeNull();
    items.set(
      "rootplate.flow",
      JSON.stringify({ v: FLOW_VERSION, state: { ...initialFlow, step: "pay" } }),
    );
    expect(loadFlow()).toBeNull();
    items.set("rootplate.flow", "{");
    expect(loadFlow()).toBeNull();
  });

  it("fills in fields a saved flow is missing", () => {
    items.set("rootplate.flow", JSON.stringify({ v: FLOW_VERSION, state: { step: "start" } }));
    expect(loadFlow()).toEqual(initialFlow);
  });

  it("never restores a question past the last one (the questions can change)", () => {
    const save = (questionIndex: unknown) =>
      items.set(
        "rootplate.flow",
        JSON.stringify({
          v: FLOW_VERSION,
          state: { ...initialFlow, step: "questions", questionIndex },
        }),
      );
    save(99);
    expect(loadFlow()?.questionIndex).toBe(QUESTIONS.length - 1);
    save(-3);
    expect(loadFlow()?.questionIndex).toBe(0);
    save("x");
    expect(loadFlow()?.questionIndex).toBe(0);
  });

  it("ignores a saved flow with the wrong shape instead of crashing the page", () => {
    const save = (state: object) =>
      items.set(
        "rootplate.flow",
        JSON.stringify({ v: FLOW_VERSION, state: { ...initialFlow, ...state } }),
      );
    for (const bad of [
      { answers: [] },
      { answers: { meal: { choices: "Dinner", other: "" } } },
      { savedFixes: [1] },
      { analysis: { foods: "soup" } },
      { detection: "soup" },
      { photoId: 5 },
      { correctionNote: "ok" },
    ]) {
      save(bad);
      expect(loadFlow()).toBeNull();
    }
  });

  it("FLOW_VERSION is bumped when a saved shape changes", () => {
    // If this fails, FlowState, Analysis or Detection changed shape: bump FLOW_VERSION in
    // lib/flow-storage.ts (so old saved flows are ignored) and record the new fingerprint.
    // Descriptions are prompt text, not shape: editing them needs no bump. (A field
    // called "description" is an object here and stays.)
    expect(Object.keys(FlowStateShape.shape).sort()).toEqual(Object.keys(initialFlow).sort());
    const shape = JSON.stringify(z.toJSONSchema(FlowStateShape), (key, value) =>
      key === "description" && typeof value === "string" ? undefined : value,
    );
    const fingerprint = createHash("sha256").update(shape).digest("hex").slice(0, 16);
    // Version 5: the result's note can say a rename was unusable (ROO-135).
    expect({ version: FLOW_VERSION, fingerprint }).toEqual({
      version: 5,
      fingerprint: "0eed88b5259b0930",
    });
  });

  it("works without storage (private browsing): nothing is kept, nothing throws", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => saveFlow({ ...initialFlow, step: "questions" })).not.toThrow();
    expect(loadFlow()).toBeNull();
  });
});
