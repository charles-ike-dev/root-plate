import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, buttonClasses } from "@/components/Button";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("Button", () => {
  it("renders a button of type button by default", () => {
    const out = html(<Button>Analyse</Button>);
    expect(out).toMatch(/^<button type="button"/);
    expect(out).toContain(">Analyse</button>");
  });

  it.each([
    ["primary", "bg-brand-fill text-on-brand"],
    ["secondary", "border border-line-strong bg-surface text-ink"],
    ["ghost", "text-muted"],
    ["soft", "bg-brand-soft text-brand-strong"],
  ] as const)("styles the %s variant", (variant, classes) => {
    expect(buttonClasses({ variant })).toContain(classes);
  });

  it("uses the label style and 20px side padding by default, small type and padding when small", () => {
    expect(buttonClasses()).toContain("px-5 py-3.5 text-label");
    expect(buttonClasses({ variant: "ghost" })).toContain("px-3 py-3.5 text-label");
    const small = buttonClasses({ size: "small" });
    expect(small).toContain("px-4 py-2.5 text-small-b");
    expect(small).not.toContain("px-5");
  });

  it("renders a link when given href", () => {
    const out = html(
      <Button href="/plans" variant="soft">
        See plans
      </Button>,
    );
    expect(out).toMatch(/^<a /);
    expect(out).toContain('href="/plans"');
    expect(out).toContain("bg-brand-soft");
  });

  it("renders a loading link as a disabled button that can't be followed", () => {
    const out = html(
      <Button href="/plans" loading>
        See plans
      </Button>,
    );
    expect(out).toMatch(/^<button /);
    expect(out).not.toContain("href");
    expect(out).toContain('disabled=""');
    expect(out).toContain('aria-busy="true"');
  });

  it("shows icons before and after the label", () => {
    const out = html(
      <Button icon={<svg data-testid="start" />} iconEnd={<svg data-testid="end" />}>
        Next
      </Button>,
    );
    expect(out.indexOf("start")).toBeLessThan(out.indexOf("Next"));
    expect(out.indexOf("Next")).toBeLessThan(out.indexOf("end"));
  });

  it("while loading: disabled, busy, a spinner instead of the icon, and the loading label", () => {
    const out = html(
      <Button loading loadingLabel="Analysing…" icon={<svg data-testid="icon" />}>
        Analyse
      </Button>,
    );
    expect(out).toContain('disabled=""');
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain("animate-spin");
    expect(out).not.toContain("data-testid");
    expect(out).toContain("Analysing…");
    expect(out).not.toContain(">Analyse<");
  });

  it("keeps the label while loading when there is no loading label", () => {
    expect(html(<Button loading>Save</Button>)).toContain("Save");
  });

  it("passes other attributes through, and keeps disabled", () => {
    const out = html(
      <Button type="submit" disabled aria-label="Unlock the page">
        Unlock
      </Button>,
    );
    expect(out).toContain('type="submit"');
    expect(out).toContain('disabled=""');
    expect(out).toContain('aria-label="Unlock the page"');
  });

  it("adds extra classes last", () => {
    expect(buttonClasses({ className: "w-full" }).endsWith(" w-full")).toBe(true);
  });
});
