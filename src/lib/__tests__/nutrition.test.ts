import { describe, expect, it } from "vitest";
import { formatSalt, saltGrams } from "@/lib/nutrition";

describe("salt, as UK labels show it", () => {
  it("is sodium × 2.5, in grams", () => {
    expect(saltGrams(400)).toBe(1);
    expect(saltGrams(0)).toBe(0);
  });

  it("shows one decimal place, and a trace as <0.1 g", () => {
    expect(formatSalt(920)).toBe("2.3 g");
    expect(formatSalt(0)).toBe("0 g");
    expect(formatSalt(10)).toBe("<0.1 g");
    expect(formatSalt(20)).toBe("0.1 g");
    // Halves round up, though 0.15 and 0.35 are just under them as floats.
    expect(formatSalt(60)).toBe("0.2 g");
    expect(formatSalt(140)).toBe("0.4 g");
    // A rescaled portion's fractional sodium is rounded once, not twice.
    expect(formatSalt(59.5)).toBe("0.1 g");
    expect(formatSalt(99.6)).toBe("0.2 g");
  });
});
