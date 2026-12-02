import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialFlow } from "@/lib/flow";
import { loadFlow, saveFlow } from "@/lib/flow-storage";
import { QUESTIONS } from "@/lib/questions";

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

  it("removes the saved flow after a reset", () => {
    saveFlow({ ...initialFlow, step: "questions" });
    saveFlow(initialFlow);
    expect(items.size).toBe(0);
    expect(loadFlow()).toBeNull();
  });

  it("ignores a flow saved by another version, an unknown step or broken JSON", () => {
    items.set("rootplate.flow", JSON.stringify({ v: 0, state: initialFlow }));
    expect(loadFlow()).toBeNull();
    items.set("rootplate.flow", JSON.stringify({ v: 1, state: { ...initialFlow, step: "pay" } }));
    expect(loadFlow()).toBeNull();
    items.set("rootplate.flow", "{");
    expect(loadFlow()).toBeNull();
  });

  it("fills in fields a saved flow is missing", () => {
    items.set("rootplate.flow", JSON.stringify({ v: 1, state: { step: "start" } }));
    expect(loadFlow()).toEqual(initialFlow);
  });

  it("never restores a question past the last one (the questions can change)", () => {
    const save = (questionIndex: unknown) =>
      items.set(
        "rootplate.flow",
        JSON.stringify({ v: 1, state: { ...initialFlow, step: "questions", questionIndex } }),
      );
    save(99);
    expect(loadFlow()?.questionIndex).toBe(QUESTIONS.length - 1);
    save(-3);
    expect(loadFlow()?.questionIndex).toBe(0);
    save("x");
    expect(loadFlow()?.questionIndex).toBe(0);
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
