import { readdirSync } from "fs";
import path from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckIcon, ICON_NAMES, Icon, StatusIcon } from "@/components/icons";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("icon set", () => {
  it("has a Figma SVG in public/icons for every icon name, and no extras", () => {
    const files = readdirSync(path.join(__dirname, "..", "..", "..", "public", "icons"))
      .filter((f) => f.endsWith(".svg"))
      .map((f) => f.replace(/\.svg$/, ""))
      .sort();
    expect(files).toEqual([...ICON_NAMES].sort());
    expect(ICON_NAMES).toHaveLength(23);
  });

  it("draws the named file as a mask, 20px by default", () => {
    const out = html(<Icon name="camera" />);
    expect(out).toContain('class="icon size-5"');
    expect(out).toContain("--icon:url(/icons/camera.svg)");
  });

  it("keeps the 20px default when given only non-size classes", () => {
    expect(html(<Icon name="info" className="mt-px text-good" />)).toContain(
      'class="icon size-5 mt-px text-good"',
    );
    expect(html(<Icon name="info" className="size-4" />)).toContain('class="icon size-4"');
  });

  it("finds a size class anywhere in the list, not only first", () => {
    // A second, larger default would win in Tailwind's order and draw it at 20px.
    expect(html(<Icon name="info" className="mt-px size-4 shrink-0" />)).toContain(
      'class="icon mt-px size-4 shrink-0"',
    );
    expect(html(<Icon name="info" className="text-good h-3 w-3" />)).not.toContain("size-5");
    // A class that only contains "size-" in its name doesn't count.
    expect(html(<Icon name="info" className="fontsize-4" />)).toContain("size-5");
  });

  it("is hidden from screen readers unless it has a label", () => {
    expect(html(<CheckIcon />)).toContain('aria-hidden="true"');
    const labelled = html(<CheckIcon label="Saved" />);
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Saved"');
    expect(labelled).not.toContain("aria-hidden");
  });
});

describe("StatusIcon", () => {
  it("puts a tick or cross in a filled circle of the tone colour", () => {
    const out = html(<StatusIcon kind="check" tone="good" />);
    expect(out).toContain("rounded-full");
    expect(out).toContain("bg-good text-surface");
    expect(out).toContain("/icons/check.svg");
    expect(html(<StatusIcon kind="x" tone="bad" />)).toContain("bg-bad text-surface");
  });

  it("draws alert and info (already circled) on a soft circle in the tone colour", () => {
    expect(html(<StatusIcon kind="alert" tone="warn" />)).toContain("bg-warn-soft text-warn");
    expect(html(<StatusIcon kind="info" tone="info" />)).toContain("bg-info-soft text-info");
  });

  it("the large badge is a 52px disc with a 26px icon in an 80px soft halo", () => {
    const out = html(<StatusIcon kind="check" tone="good" size="lg" label="Payment successful" />);
    expect(out).toMatch(
      /^<span[^>]*size-20[^>]*bg-good-soft[^>]*role="img"[^>]*aria-label="Payment successful"/,
    );
    expect(out).toContain("size-13");
    expect(out).toContain("size-6.5");
  });

  it("is decorative without a label and announced with one", () => {
    expect(html(<StatusIcon kind="check" tone="good" />)).toMatch(/^<span[^>]*aria-hidden="true"/);
    expect(html(<StatusIcon kind="x" tone="bad" label="Avoid" />)).toContain('aria-label="Avoid"');
  });
});
