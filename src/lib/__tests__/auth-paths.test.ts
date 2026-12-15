import { describe, expect, it } from "vitest";
import { HOME_PATH, safeReturnPath, signInHref } from "@/lib/auth-paths";

describe("safeReturnPath", () => {
  it("keeps a path on this site, with its query and fragment", () => {
    expect(safeReturnPath("/meals")).toBe("/meals");
    expect(safeReturnPath("/meals/abc?tab=photo#top")).toBe("/meals/abc?tab=photo#top");
    // Whatever it says, the result is never another site.
    for (const tricky of ["/./meals", "/a/../meals", "/meals?next=//evil.example"]) {
      expect(safeReturnPath(tricky)).toMatch(/^\/(?![/\\])/);
    }
  });

  it.each([
    undefined,
    null,
    "",
    "meals",
    "//evil.example",
    "/\\evil.example",
    "/.//evil.example",
    "/..//evil.example",
    "/%2e//evil.example",
    "/a/..//evil.example",
    "/\t/evil.example",
    "https://evil.example/meals",
    "javascript:alert(1)",
    "/sign-in",
    "/sign-in?next=/meals",
  ])("sends %j to Home", (value) => {
    expect(safeReturnPath(value)).toBe(HOME_PATH);
  });
});

describe("signInHref", () => {
  it("names where to come back to", () => {
    expect(signInHref("/meals?page=2")).toBe("/sign-in?next=%2Fmeals%3Fpage%3D2");
  });

  it("leaves it out for Home, or for a path it won't follow", () => {
    expect(signInHref(HOME_PATH)).toBe("/sign-in");
    expect(signInHref("//evil.example")).toBe("/sign-in");
  });
});
