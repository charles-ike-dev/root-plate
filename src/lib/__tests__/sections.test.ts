import { afterEach, describe, expect, it, vi } from "vitest";
import { findSection } from "@/lib/sections";

/** A stand-in element: visible when it has a box. */
const el = (visible: boolean) => ({ getClientRects: () => (visible ? [{}] : []) });

function page(marked: ReturnType<typeof el>[], byId: ReturnType<typeof el> | null = null) {
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  vi.stubGlobal("document", {
    querySelectorAll: () => marked,
    getElementById: () => byId,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("findSection", () => {
  it("picks the visible one of the marked sections (phone disclaimer or footer)", () => {
    const hidden = el(false);
    const shown = el(true);
    page([hidden, shown]);
    expect(findSection("about-the-estimates")).toBe(shown);
  });

  it("finds a section by id when none is marked", () => {
    const byId = el(true);
    page([], byId);
    expect(findSection("how-it-works")).toBe(byId);
  });

  it("is null when the section isn't on screen", () => {
    page([el(false)], el(false));
    expect(findSection("about-the-estimates")).toBeNull();
  });
});
