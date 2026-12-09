import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DISCLAIMER_TEXT } from "@/components/Disclaimer";
import { ICON_NAMES } from "@/components/icons";
import { AboutEstimates, ESTIMATES_NOTE } from "@/components/landing/AboutEstimates";
import { Features } from "@/components/landing/Features";

/** Each point of the in-app disclaimer, as it says it. */
const POINTS = [
  "general information",
  "20 to 40 per cent",
  "medical or nutritional advice",
  "a reliable allergen check",
  "doctor or registered dietitian",
];

describe("the landing page's note on accuracy", () => {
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
