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
  });
});
