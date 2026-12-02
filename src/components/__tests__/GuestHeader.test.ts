import { describe, expect, it } from "vitest";
import { NAV, showSignIn } from "@/components/shell/GuestHeader";

describe("guest header", () => {
  it("offers Sign in everywhere but the auth pages, once the sign-in page exists", () => {
    expect(showSignIn("/", true)).toBe(true);
    expect(showSignIn("/analyse/result", true)).toBe(true);
    for (const page of ["/sign-in", "/sign-up", "/reset-password", "/reset-password/new"]) {
      expect(showSignIn(page, true)).toBe(false);
    }
    // Not even a look-alike path is mistaken for an auth page.
    expect(showSignIn("/sign-in-help", true)).toBe(true);
  });

  it("doesn't offer Sign in before the sign-in page exists", () => {
    expect(showSignIn("/", false)).toBe(false);
  });

  it("has the design's navigation and no Corrections link", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Analyse a meal",
      "How it works",
      "About the estimates",
    ]);
    expect(NAV.some((n) => n.href.includes("corrections"))).toBe(false);
  });
});
