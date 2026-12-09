import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCLAIMER_TEXT } from "@/components/Disclaimer";
import { ICON_NAMES } from "@/components/icons";
import { AboutEstimates, ESTIMATES_NOTE } from "@/components/landing/AboutEstimates";
import { faqItems } from "@/components/landing/Faq";
import { Features } from "@/components/landing/Features";

/** Each point of the in-app disclaimer, as it says it. */
const POINTS = [
  "general information only",
  "20 to 40 per cent",
  "medical or nutritional advice",
  "a reliable allergen check",
  "doctor or registered dietitian",
];

describe("the landing page's note on accuracy", () => {
  it("is checked again whenever the in-app disclaimer changes", () => {
    // Changed DISCLAIMER_TEXT? Make ESTIMATES_NOTE and POINTS say the same, then update this.
    expect(DISCLAIMER_TEXT).toBe(
      "Estimates for general information only. Calories from photos can be off by 20 to 40 per cent. Not medical or nutritional advice, and not a reliable allergen check. Speak to a doctor or registered dietitian for personal guidance.",
    );
  });

  it("says every point the in-app disclaimer says, in the same words", () => {
    const note = ESTIMATES_NOTE;
    for (const point of POINTS) {
      expect(DISCLAIMER_TEXT, point).toContain(point);
      expect(note, point).toContain(point);
    }
  });

  it("is shown in the block", () => {
    const html = renderToStaticMarkup(<AboutEstimates />);
    expect(html).toContain(ESTIMATES_NOTE);
  });
});

describe("the feature cards", () => {
  it("draw their icons with the shared icon component", () => {
    const html = renderToStaticMarkup(<Features />);
    // The shared Icon draws a mask from /icons/<name>.svg (components/icons.tsx).
    const drawn = [...html.matchAll(/--icon:url\(\/icons\/([a-z-]+)\.svg\)/g)].map((m) => m[1]);
    expect(drawn).toHaveLength(6);
    for (const name of drawn) expect(ICON_NAMES).toContain(name);
    expect(html).not.toContain("<img");
  });
});

describe("the FAQ", () => {
  it("has no placeholder answer (ROO-113: none goes live)", () => {
    for (const accounts of [false, true]) {
      for (const { answer } of faqItems(accounts, accounts)) {
        expect(answer).not.toMatch(/[|]|to confirm|TBC|TODO/i);
      }
    }
  });

  it("says what the app does today: no accounts or My meals before they exist", () => {
    const now = faqItems(false, false)
      .map((i) => i.answer)
      .join(" ");
    expect(now).toContain("without an account today");
    expect(now).not.toMatch(/My meals/);
    const later = faqItems(true, true)
      .map((i) => i.answer)
      .join(" ");
    expect(later).toContain("a free account gives you 5 credits every month");
    expect(later).toContain("the Free plan’s limit of 10 meals");
    expect(later).toContain("My meals");
  });

  it("answers the medical question with the disclaimer's points", () => {
    const medical = faqItems().find((i) => i.question === "Is Rootplate medical advice?")!;
    expect(medical.answer).toBe(`No. ${ESTIMATES_NOTE}`);
  });
});
