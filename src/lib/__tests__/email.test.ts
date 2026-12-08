import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* Sending email (ROO-136): Resend faked with a stubbed fetch; previews in a temp folder. */

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-email-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("EMAIL_FROM", "Rootplate <hello@mail.example.com>");
  vi.stubEnv("EMAIL_PREVIEW", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.resetModules();
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await fs.rm(dir, { recursive: true, force: true });
});

const load = () => import("@/lib/email");
const email = {
  to: "ada@example.com",
  subject: "Confirm your account",
  html: "<p>Hi</p>",
  text: "Hi",
  tag: "confirm-account",
};

/** A fake Resend: records each call, answers with `status` and `body`. */
const fakeResend = (status = 200, body: object = { id: "em_123" }) => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json(body, { status });
    }),
  );
  return calls;
};

describe("sending through Resend", () => {
  it("sends one email with both parts, its tag and idempotency key", async () => {
    const calls = fakeResend();
    const { sendEmail } = await load();
    const sent = await sendEmail({ ...email, idempotencyKey: "confirm-account/u1/t1" });
    expect(sent).toEqual({ id: "em_123" });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("confirm-account/u1/t1");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "Rootplate <hello@mail.example.com>",
      to: ["ada@example.com"],
      subject: "Confirm your account",
      html: "<p>Hi</p>",
      text: "Hi",
      tags: [{ name: "kind", value: "confirm-account" }],
    });
  });

  it("never logs the recipient's address", async () => {
    fakeResend(422, { message: "The domain is not verified." });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail } = await load();
    await expect(sendEmail(email)).rejects.toThrow("couldn't be sent");
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/422 The domain is not verified/));
    expect(JSON.stringify(errors.mock.calls)).not.toContain("ada@example.com");
  });

  it("marks a busy or unreachable provider as worth retrying, a refusal not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [status, retryable] of [
      [429, true],
      [503, true],
      [401, false],
    ] as const) {
      fakeResend(status, { message: "x" });
      const { sendEmail, EmailError } = await load();
      const err = await sendEmail(email).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(EmailError);
      expect(err).toMatchObject({ retryable, status });
    }
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    const { sendEmail } = await load();
    await expect(sendEmail(email)).rejects.toMatchObject({ retryable: true });
  });

  it("refuses an address or subject that could add headers, before any call", async () => {
    const calls = fakeResend();
    const { sendEmail } = await load();
    for (const to of ["a@b.com, c@d.com", "a@b.com\r\nBcc: c@d.com", "not an address", ""]) {
      await expect(sendEmail({ ...email, to })).rejects.toThrow("isn't an email address");
    }
    await expect(sendEmail({ ...email, tag: "bad tag" })).rejects.toThrow("tag");
    await expect(sendEmail({ ...email, text: "" })).rejects.toThrow("plain text");
    expect(calls).toHaveLength(0);
    await sendEmail({ ...email, subject: "Hi\r\nBcc: c@d.com" });
    expect(JSON.parse(calls[0].init.body as string).subject).toBe("Hi Bcc: c@d.com");
  });
});

describe("without sending (development, tests, EMAIL_PREVIEW)", () => {
  it("writes the email to data/emails instead, with its headers", async () => {
    const { sendEmail } = await load();
    const sent = await sendEmail(email);
    expect(sent.id).toMatch(/^preview:/);
    expect(sent.preview).toMatch(/^data[\\/]emails[\\/].+-confirm-account-[0-9a-f]{6}\.html$/);
    const html = await fs.readFile(path.join(dir, sent.preview!), "utf8");
    expect(html).toContain("<p>Hi</p>");
    expect(html).toMatch(/^<!--\n[^]*To: ada@example.com[^]*-->/);
    const txt = await fs.readFile(path.join(dir, sent.preview!.replace(/html$/, "txt")), "utf8");
    expect(txt).toBe(
      "From: Rootplate <hello@mail.example.com>\nTo: ada@example.com\n" +
        "Subject: Confirm your account\nTag: confirm-account\n\nHi\n",
    );
  });

  it("previews with a key too when EMAIL_PREVIEW=1, and never calls Resend", async () => {
    const calls = fakeResend();
    vi.stubEnv("EMAIL_PREVIEW", "1");
    const { sendEmail } = await load();
    expect((await sendEmail(email)).preview).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("refuses to send in production without a key, and says why only in the log", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail, emailProblem } = await load();
    expect(emailProblem()).toMatch(/RESEND_API_KEY/);
    const err = (await sendEmail(email).catch((e: unknown) => e)) as Error;
    expect(err.message).toBe("Email isn't set up on the server.");
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/RESEND_API_KEY/));
  });
});

describe("setup problems (startup log and health check)", () => {
  it("names a missing key in production, a bad sender, and previews in production", async () => {
    const { emailProblem } = await load();
    expect(emailProblem()).toBe(null); // development: previews
    vi.stubEnv("RESEND_API_KEY", "re_test");
    for (const from of ["hello@mail.example.com", "Rootplate <hello@mail.example.com>"]) {
      vi.stubEnv("EMAIL_FROM", from);
      expect(emailProblem()).toBe(null);
    }
    for (const from of ["", "Rootplate", "a@b.com, c@d.com", "<a@b.com>"]) {
      vi.stubEnv("EMAIL_FROM", from);
      expect(emailProblem()).toMatch(/EMAIL_FROM/);
    }
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_PREVIEW", "1");
    expect(emailProblem()).toMatch(/EMAIL_PREVIEW/);
    const { settingProblems } = await import("@/lib/startup-checks");
    expect(settingProblems()).toContain(emailProblem());
  });
});

describe("the shared layout", () => {
  it("escapes everything given, and has the button's link in the plain text too", async () => {
    const { emailLayout } = await import("@/lib/email-layout");
    const { html, text } = emailLayout({
      heading: "Welcome, <b>Ada</b>",
      paragraphs: ['Tap "Confirm" & go.'],
      action: { label: "Confirm", url: "https://rootplate.example/confirm?t=1&u=2" },
      note: "The link stops working in 24 hours.",
    });
    expect(html).toContain("Welcome, &lt;b&gt;Ada&lt;/b&gt;");
    expect(html).toContain("Tap &quot;Confirm&quot; &amp; go.");
    expect(html).toContain('href="https://rootplate.example/confirm?t=1&amp;u=2"');
    expect(html).not.toContain("<b>");
    expect(text).toContain("Confirm: https://rootplate.example/confirm?t=1&u=2");
    expect(text).toContain("The link stops working in 24 hours.");
  });

  it("takes only https links (http://localhost in development)", async () => {
    const { emailLayout } = await import("@/lib/email-layout");
    const go = (url: string) => () =>
      emailLayout({ heading: "x", paragraphs: [], action: { label: "Go", url } });
    expect(go("javascript:alert(1)")).toThrow("https");
    expect(go("http://evil.example/")).toThrow("https");
    expect(go("http://localhost:3000/confirm")).not.toThrow();
    vi.stubEnv("NODE_ENV", "production");
    expect(go("http://localhost:3000/confirm")).toThrow("https");
  });
});
