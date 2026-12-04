import { describe, expect, it, vi } from "vitest";
import { API_HEADERS, contentSecurityPolicy, securityHeaders } from "@/lib/security-headers";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe("the Content Security Policy", () => {
  it("allows only the app's own scripts, and no eval outside development", () => {
    const csp = contentSecurityPolicy(false);
    expect(directive(csp, "default-src")).toBe("'self'");
    expect(directive(csp, "script-src")).toBe("'self' 'unsafe-inline'");
    expect(directive(csp, "connect-src")).toBe("'self'");
    expect(directive(csp, "object-src")).toBe("'none'");
    expect(directive(csp, "frame-ancestors")).toBe("'none'");
    expect(directive(csp, "base-uri")).toBe("'self'");
    expect(directive(csp, "form-action")).toBe("'self'");
  });

  it("allows eval in development, where React needs it", () => {
    expect(directive(contentSecurityPolicy(true), "script-src")).toContain("'unsafe-eval'");
  });

  it("lets the photo preview show (blob: images)", () => {
    expect(directive(contentSecurityPolicy(false), "img-src")).toContain("blob:");
  });

  it("shows saved meals' photos from Supabase Storage, for images only", () => {
    const csp = contentSecurityPolicy(false);
    expect(directive(csp, "img-src")).toContain("https://*.supabase.co");
    expect(directive(csp, "connect-src")).not.toContain("supabase");
    expect(directive(csp, "script-src")).not.toContain("supabase");
  });

  it("allows only the app's own Supabase project when built with its address", async () => {
    vi.stubEnv("SUPABASE_URL", "https://abc.supabase.co/");
    vi.resetModules();
    const fresh = await import("@/lib/security-headers");
    const img = directive(fresh.contentSecurityPolicy(false), "img-src");
    expect(img).toContain("https://abc.supabase.co");
    expect(img).not.toContain("*");
  });
});

describe("the security headers", () => {
  it("include the standard protections, with the camera for the app only", () => {
    const headers = Object.fromEntries(securityHeaders(false).map((h) => [h.key, h.value]));
    expect(Object.keys(headers).sort()).toEqual([
      "Content-Security-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "X-Frame-Options",
    ]);
    expect(headers["Permissions-Policy"]).toContain("camera=(self)");
    expect(headers["Permissions-Policy"]).toContain("microphone=()");
  });

  it("leave out HSTS in development", () => {
    expect(securityHeaders(true).map((h) => h.key)).not.toContain("Strict-Transport-Security");
    expect(securityHeaders(false).find((h) => h.key === "Strict-Transport-Security")?.value).toBe(
      "max-age=63072000",
    );
  });

  it("keep API answers out of every cache", () => {
    expect(API_HEADERS).toEqual([{ key: "Cache-Control", value: "no-store" }]);
  });
});
