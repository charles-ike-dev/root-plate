import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  checkDatabase,
  checkPhotoStorage,
  googleSignInProblem,
  warnOldUsageFiles,
} from "@/lib/startup-checks";

describe("the database check at startup", () => {
  let exit: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "");
  });

  const start = (env: { NODE_ENV: string; DATABASE_URL: string; allow?: string }) => {
    vi.stubEnv("NODE_ENV", env.NODE_ENV);
    vi.stubEnv("DATABASE_URL", env.DATABASE_URL);
    if (env.allow) vi.stubEnv("ALLOW_EMBEDDED_DATABASE", env.allow);
    checkDatabase();
    return exit.mock.calls.length > 0;
  };

  it("stops production without a database", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "" })).toBe(true);
  });

  it("stops production on an embedded database, unless the browser tests allow it", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "pglite:data/pglite" })).toBe(true);
    exit.mockClear();
    expect(start({ NODE_ENV: "production", DATABASE_URL: "pglite:memory", allow: "1" })).toBe(
      false,
    );
  });

  it("lets production start on Postgres, and development on anything", () => {
    expect(start({ NODE_ENV: "production", DATABASE_URL: "postgres://u@db.example/x" })).toBe(
      false,
    );
    expect(start({ NODE_ENV: "development", DATABASE_URL: "" })).toBe(false); // data/pglite
  });
});

describe("the photo storage check at startup", () => {
  let exit: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  });

  it("stops production without Supabase Storage, unless the browser tests allow it", () => {
    vi.stubEnv("NODE_ENV", "production");
    checkPhotoStorage();
    expect(exit).toHaveBeenCalledWith(1);
    exit.mockClear();
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "1");
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
  });

  it("starts with Supabase, and warns when the CSP won't show its links", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    vi.stubEnv("SUPABASE_URL", "https://proj.supabase.co");
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    vi.stubEnv("SUPABASE_URL", "https://photos.example.com");
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Content Security Policy"));
  });

  it("stops on a SUPABASE_URL that isn't an address", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    vi.stubEnv("SUPABASE_URL", "proj.supabase.co");
    checkPhotoStorage();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("lets development store photos on this machine", () => {
    vi.stubEnv("NODE_ENV", "development");
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
    vi.stubEnv("SUPABASE_URL", "https://proj.supabase.co/storage/v1"); // a path: only warned
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no path"));
  });

  it("refuses to send the service key over plain http, except on this machine", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    vi.stubEnv("SUPABASE_URL", "http://proj.supabase.co");
    checkPhotoStorage();
    expect(exit).toHaveBeenCalledWith(1);
    exit.mockClear();
    vi.stubEnv("SUPABASE_URL", "http://localhost:54321");
    checkPhotoStorage();
    expect(exit).not.toHaveBeenCalled();
  });
});

describe("the old AI cost files at startup", () => {
  it("warns that data/ai-usage isn't read any more, until it's deleted", async () => {
    const { promises: fs } = await import("fs");
    const os = await import("os");
    const path = await import("path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-usage-"));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => fs.rm(dir, { recursive: true, force: true }));
    warnOldUsageFiles();
    expect(warn).not.toHaveBeenCalled();
    await fs.mkdir(path.join(dir, "data", "ai-usage"), { recursive: true });
    warnOldUsageFiles(); // an empty folder: nothing left to delete
    expect(warn).not.toHaveBeenCalled();
    await fs.writeFile(path.join(dir, "data", "ai-usage", "2026-11-01.jsonl"), "{}");
    warnOldUsageFiles();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("data/ai-usage isn't read"));
  });
});

describe("the site address at startup", () => {
  it("warns in production when shared links would use localhost or plain http", async () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [url, warns] of [
      ["", true],
      ["rootplate.example", true], // not an address: the localhost fallback
      ["http://rootplate.example", true],
      ["https://rootplate.example", false],
    ] as const) {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", url);
      vi.resetModules(); // the address is read when the module loads (as at build time)
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { warnSettings } = await import("@/lib/startup-checks");
      warnSettings();
      const said = warn.mock.calls.some((c) => String(c[0]).includes("Shared links"));
      expect(said, url || "(unset)").toBe(warns);
      warn.mockRestore();
    }
  });
});

describe("Google sign-in's settings", () => {
  it("is fine with both or neither, and names the one missing", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(googleSignInProblem()).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_ID", "id.apps.googleusercontent.com");
    expect(googleSignInProblem()).toMatch(/GOOGLE_CLIENT_SECRET is not set/);
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    expect(googleSignInProblem(true)).toBeNull();
    // Both set while the code still keeps Google off (until ROO-67): said, not silent.
    expect(googleSignInProblem(false)).toMatch(/stays off until the sign-in page/);
    vi.stubEnv("GOOGLE_CLIENT_ID", " ");
    expect(googleSignInProblem()).toMatch(/GOOGLE_CLIENT_ID is not set/);
  });
});
