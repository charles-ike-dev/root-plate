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
  idempotencyKey: "confirm-account/u1/t1",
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
    const sent = await sendEmail(email);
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

  it("never logs the recipient's address, even one Resend's message quotes", async () => {
    fakeResend(422, { name: "validation_error", message: "Invalid `to`: ada@example.com." });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail } = await load();
    await expect(sendEmail(email)).rejects.toThrow("couldn't be sent");
    expect(errors).toHaveBeenCalledWith(
      expect.stringMatching(/422 validation_error Invalid `to`: <address>/),
    );
    expect(JSON.stringify(errors.mock.calls)).not.toContain("ada@example.com");
  });

  it("marks a busy or unreachable provider as worth retrying, a refusal not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [status, name, retryable] of [
      [429, "rate_limit_exceeded", true],
      [429, "daily_quota_exceeded", false], // won't clear for hours
      [429, "monthly_quota_exceeded", false],
      [503, "internal_server_error", true],
      [401, "missing_api_key", false],
      // The same key still being sent (after a timeout): try again; a different payload: no.
      [409, "concurrent_idempotent_requests", true],
      [409, "invalid_idempotent_request", false],
    ] as const) {
      fakeResend(status, { name, message: "x" });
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
    // A key a header can't carry, or too long (never cut: two events would become one).
    for (const idempotencyKey of ["receipt/caf\u00e9", "a\nb", "a b", "x".repeat(257), ""]) {
      await expect(sendEmail({ ...email, idempotencyKey })).rejects.toMatchObject({
        retryable: false,
        message: expect.stringMatching(/idempotency key/),
      });
    }
    await expect(sendEmail({ ...email, text: "" })).rejects.toThrow("plain text");
    expect(calls).toHaveLength(0);
    await sendEmail({ ...email, subject: "Hi\r\nBcc: c@d.com" });
    expect(JSON.parse(calls[0].init.body as string).subject).toBe("Hi Bcc: c@d.com");
    // The joiners names and emoji need stay; bidi controls go.
    const family = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}";
    await sendEmail({ ...email, subject: `Mehr\u200cnaz ${family}\u202e!` });
    expect(JSON.parse(calls[1].init.body as string).subject).toBe(`Mehr\u200cnaz ${family}!`);
    // An invisible soft hyphen goes without a trace; a long subject is cut whole emoji.
    await sendEmail({ ...email, subject: "Bolo\u00adgnese" });
    expect(JSON.parse(calls[2].init.body as string).subject).toBe("Bolognese");
    await sendEmail({ ...email, subject: `${"a".repeat(199)}${family}${family}` });
    expect(JSON.parse(calls[3].init.body as string).subject).toBe(`${"a".repeat(199)}${family}`);
  });

  it("refuses control or invisible characters in an address", async () => {
    const calls = fakeResend();
    const { sendEmail } = await load();
    for (const to of [
      "ada\u0085bcc@example.com",
      "ada\u202e@example.com",
      "ada@exa\u0000mple.com",
    ]) {
      await expect(sendEmail({ ...email, to })).rejects.toThrow("isn't an email address");
    }
    expect(calls).toHaveLength(0);
  });

  it("is an EmailError, with Resend's wait, whatever the answer looks like", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const answer = (status: number, body: string, headers: Record<string, string> = {}) =>
      vi.stubGlobal("fetch", async () => new Response(body, { status, headers }));
    const { sendEmail, EmailError } = await load();
    answer(503, "null");
    await expect(sendEmail(email)).rejects.toMatchObject({ retryable: true, status: 503 });
    answer(429, '{"name": 1}', { "retry-after": "2" });
    const err = await sendEmail(email).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmailError);
    expect(err).toMatchObject({ retryable: true, retryAfterSeconds: 2 });
    answer(200, "null"); // accepted, its answer unreadable: sent
    expect(await sendEmail(email)).toEqual({ id: "unknown" });
  });

  it("logs a network failure without the request's details", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_secret_value");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", () =>
      Promise.reject(new TypeError('"Bearer re_secret_value" is an invalid header value')),
    );
    const { sendEmail } = await load();
    await expect(sendEmail(email)).rejects.toMatchObject({ retryable: true });
    expect(JSON.stringify(errors.mock.calls)).not.toContain("re_secret_value");
  });

  it("refuses a key with characters a header can't carry", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_abc\nxyz");
    const { emailProblem } = await load();
    expect(emailProblem()).toMatch(/RESEND_API_KEY has spaces/);
  });

  it("removes hidden tag characters outside flags, and caps a subject's length", async () => {
    const calls = fakeResend();
    const { sendEmail } = await load();
    const hidden = Array.from("click evil", (ch) =>
      String.fromCodePoint(0xe0000 + ch.charCodeAt(0)),
    ).join("");
    await sendEmail({ ...email, subject: `Hi${hidden}` });
    expect(JSON.parse(calls[0].init.body as string).subject).toBe("Hi");
    await expect(sendEmail({ ...email, subject: hidden })).rejects.toThrow("needs a subject");
    await expect(sendEmail({ ...email, subject: "\u200d " })).rejects.toThrow("needs a subject");
    await sendEmail({ ...email, subject: `Hello a${"\u0301".repeat(5000)}` });
    expect(JSON.parse(calls[1].init.body as string).subject).toBe("Hello");
  });

  it("is an EmailError even when Resend's message isn't text", async () => {
    fakeResend(400, { name: "validation_error", message: { to: ["invalid"] } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail, EmailError } = await load();
    await expect(sendEmail(email)).rejects.toBeInstanceOf(EmailError);
  });

  it("checks a very long address quickly (no slow pattern)", async () => {
    fakeResend();
    const { sendEmail } = await load();
    const started = Date.now();
    // Within the length limit, the pattern's worst case: still quick.
    await expect(sendEmail({ ...email, to: `a@${"b.".repeat(125)}` })).rejects.toThrow();
    for (const to of [`a@${".".repeat(250_000)} `, `a@${"b.".repeat(100_000)}`]) {
      await expect(sendEmail({ ...email, to })).rejects.toThrow("isn't an email address");
      await expect(sendEmail({ ...email, replyTo: to })).rejects.toThrow("reply-to");
    }
    expect(Date.now() - started).toBeLessThan(5000); // a slow pattern takes minutes
  });

  it("keeps the England flag in a subject, and redacts any address Resend quotes", async () => {
    const calls = fakeResend(422, { message: "Bad: ada@example.com, o'brien@x.com, x(y)@d.com" });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail } = await load();
    const england = "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
    await sendEmail({ ...email, subject: `Go ${england}` }).catch(() => {});
    expect(JSON.parse(calls[0].init.body as string).subject).toBe(`Go ${england}`);
    const logged = JSON.stringify(errors.mock.calls);
    for (const part of ["ada@", "brien@", "y)@"]) expect(logged).not.toContain(part);
  });

  it("counts an accepted email as sent even when Resend's answer is lost", async () => {
    fakeResend(200, {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sendEmail } = await load();
    expect(await sendEmail(email)).toEqual({ id: "unknown" });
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
        "Subject: Confirm your account\nTag: confirm-account\n" +
        "Idempotency-Key: confirm-account/u1/t1\n\nHi\n",
    );
  });

  it("previews with a key too when EMAIL_PREVIEW=1, and never calls Resend", async () => {
    const calls = fakeResend();
    vi.stubEnv("EMAIL_PREVIEW", "1");
    const { sendEmail } = await load();
    expect((await sendEmail(email)).preview).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("never lets a header close the preview file's comment", async () => {
    const { sendEmail } = await load();
    const sent = await sendEmail({ ...email, subject: "Meal ---><img src=x onerror=alert(1)>" });
    const html = await fs.readFile(path.join(dir, sent.preview!), "utf8");
    expect(html.indexOf("-->")).toBe(html.indexOf("\n-->\n") + 1); // only the real end
    const body = html.slice("<!--".length, html.indexOf("-->"));
    expect(body).not.toMatch(/--/);
  });

  it("refuses, never quietly previews, with EMAIL_PREVIEW left on in real production", async () => {
    fakeResend();
    vi.stubEnv("EMAIL_PREVIEW", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail } = await load();
    await expect(sendEmail(email)).rejects.toThrow("isn't set up");
    vi.stubEnv("VERCEL_ENV", "preview"); // fine on a preview deployment
    expect((await sendEmail(email)).id).toMatch(/^preview:/);
  });

  it("fails as an EmailError when the preview can't be written", async () => {
    await fs.writeFile(path.join(dir, "data"), "a file where the folder should be");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail, EmailError } = await load();
    const err = await sendEmail(email).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmailError);
    expect(err).toMatchObject({ retryable: false });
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
    for (const from of [
      "hello@mail.example.com",
      "Rootplate <hello@mail.example.com>",
      '"Rootplate, Ltd." <hello@mail.example.com>',
    ]) {
      vi.stubEnv("EMAIL_FROM", from);
      expect(emailProblem()).toBe(null);
    }
    for (const from of [
      "",
      "Rootplate",
      "a@b.com, c@d.com",
      "<a@b.com>",
      "Rootplate, Ltd <hello@mail.example.com>", // a comma needs quotes, or Resend refuses
      '"Root\u0000plate" <hello@mail.example.com>',
    ]) {
      vi.stubEnv("EMAIL_FROM", from);
      expect(emailProblem()).toMatch(/EMAIL_FROM/);
    }
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_PREVIEW", "1");
    expect(emailProblem()).toMatch(/EMAIL_PREVIEW/);
    const { settingProblems } = await import("@/lib/startup-checks");
    // Not an outage before a feature sends email (EMAIL_REQUIRED), only a startup warning.
    expect(settingProblems()).not.toContain(emailProblem());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { warnSettings } = await import("@/lib/startup-checks");
    warnSettings();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/EMAIL_PREVIEW/));
    // Fine where previews belong: Vercel's previews and the browser tests' build.
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(emailProblem()).toBe(null);
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "1");
    expect(emailProblem()).toBe(null);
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
    const { EmailError } = await import("@/lib/email");
    expect(() =>
      emailLayout({ heading: "x", paragraphs: [], action: { label: "Go", url: "http://x.com/" } }),
    ).toThrow(EmailError);
    const go = (url: string) => () =>
      emailLayout({ heading: "x", paragraphs: [], action: { label: "Go", url } });
    expect(go("javascript:alert(1)")).toThrow("https");
    expect(go("http://evil.example/")).toThrow("https");
    expect(go("http://localhost:3000/confirm")).not.toThrow();
    expect(go("http://localhost:3000")).not.toThrow();
    expect(go("http://localhost:3000?t=1")).not.toThrow();
    expect(go("http://localhost.evil.example/")).toThrow("https");
    vi.stubEnv("NODE_ENV", "production");
    expect(go("http://localhost:3000/confirm")).toThrow("https");
    vi.stubEnv("ALLOW_EMBEDDED_DATABASE", "1"); // the browser tests' build
    expect(go("http://localhost:3100/confirm")).not.toThrow();
  });
});
