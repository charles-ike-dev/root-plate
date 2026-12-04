import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";

describe("dates, the UK way", () => {
  it("reads like 19 November 2026, in UK time", () => {
    expect(formatDate("2026-11-19T10:00:00Z")).toBe("19 November 2026");
    // 23:30 UTC on 30 June is already 1 July in London (summer time).
    expect(formatDate(new Date("2026-06-30T23:30:00Z"))).toBe("1 July 2026");
  });

  it("is empty for a missing or unreadable date, never today's or a crash", () => {
    for (const bad of ["", "not a date", undefined, null, {}]) expect(formatDate(bad)).toBe("");
    expect(formatDate(Date.UTC(2026, 10, 19))).toBe("19 November 2026"); // a number too
  });
});
