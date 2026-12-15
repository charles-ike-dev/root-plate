import { readdir, readFile } from "fs/promises";
import path from "path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { accounts, rateLimitHits, sessions, users } from "@/db/schema";

// Sign-in (ROO-65): Better Auth through the app's own route, on this file's Postgres in
// memory (vitest.config.mts). The route, auth.ts and rate-limit.ts read the environment
// when loaded, so each test loads fresh copies after setting it.

// Hashing passwords (scrypt) is slow on purpose, and the first test also opens the database.
vi.setConfig({ testTimeout: 30_000 });

const headersMock = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => headersMock.current }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

async function load(env: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.resetModules();
  const route = await import("@/app/api/auth/[...all]/route");
  const session = await import("@/lib/session");
  const { auth } = await import("@/lib/auth");
  return { route, session, auth };
}

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";

function post(path: string, body: unknown, ip = "1.2.3.4", extra: Record<string, string> = {}) {
  return new Request(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      "x-forwarded-for": ip,
      ...extra,
    },
    body: JSON.stringify(body),
  });
}

/** The session cookie a response sets, as "name=value" for a later request. */
function cookieFrom(res: Response): string {
  const set = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  if (!set) throw new Error(`no session cookie (status ${res.status})`);
  return set.split(";")[0];
}

async function signUp(
  POST: (req: Request) => Promise<Response>,
  email = "ada@example.com",
  ip?: string,
) {
  return POST(post("/sign-up/email", { name: "Ada", email, password: PASSWORD }, ip));
}

beforeEach(async () => {
  // Keys (the session cookie's signature, hashed addresses) come from the admin secret.
  vi.stubEnv("ADMIN_TOKEN", "auth-tests-admin-key-0123456789abcdef");
  const database = await db();
  await database.delete(rateLimitHits);
  await database.delete(users); // sessions and accounts go with them
  headersMock.current = new Headers();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signing up and in", () => {
  it("creates the person, stores only a hash of the password, and signs them in", async () => {
    const { route } = await load();
    const res = await signUp(route.POST);
    expect(res.status).toBe(200);

    const database = await db();
    const [user] = await database.select().from(users);
    expect(user).toMatchObject({ email: "ada@example.com", name: "Ada", isAdmin: false });
    expect(user.emailVerified).toBe(false);
    expect(user.emailVerifiedAt).toBeNull();
    const [account] = await database.select().from(accounts);
    expect(account.providerId).toBe("credential");
    expect(account.password).not.toContain(PASSWORD);
    expect(account.password).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/); // scrypt: salt:key
    // No address or browser name kept with the session.
    const [session] = await database.select().from(sessions);
    expect(session).toMatchObject({ ipAddress: null, userAgent: null, userId: user.id });
  });

  it("sets an HttpOnly, SameSite session cookie lasting 30 days", async () => {
    const { route } = await load();
    const res = await signUp(route.POST);
    const set = res.headers.getSetCookie().find((c) => c.includes("session_token"))!;
    expect(set).toMatch(/^rootplate\.session_token=/);
    expect(set).toMatch(/; HttpOnly/i);
    expect(set).toMatch(/; SameSite=Lax/i);
    expect(set).toMatch(/; Path=\//i);
    expect(set).toMatch(new RegExp(`; Max-Age=${30 * 24 * 60 * 60}\\b`, "i"));
  });

  it("makes the cookie Secure (with the __Secure- prefix) in production", async () => {
    // The browser tests' production build, where the endpoints answer before the pages ship.
    const { route } = await load({ NODE_ENV: "production", E2E_DEV_PAGES: "1" });
    const res = await signUp(route.POST);
    const set = res.headers.getSetCookie().find((c) => c.includes("session_token"))!;
    expect(set).toMatch(/^__Secure-rootplate\.session_token=/);
    expect(set).toMatch(/; Secure/i);
    expect(set).toMatch(/; HttpOnly/i);
    expect(set).toMatch(/; SameSite=Lax/i);
    // And it is read back.
    const { session } = await load({ NODE_ENV: "production", E2E_DEV_PAGES: "1" });
    const cookie = set.split(";")[0];
    expect(await session.userFrom(new Headers({ cookie }))).toMatchObject({ name: "Ada" });
  });

  it("stays off in production until the sign-up or sign-in page ships", async () => {
    const { route } = await load({ NODE_ENV: "production", E2E_DEV_PAGES: "" });
    expect((await signUp(route.POST)).status).toBe(404);
    expect((await route.GET(new Request(`${ORIGIN}/api/auth/get-session`))).status).toBe(404);
    expect(await (await db()).select().from(users)).toHaveLength(0);
  });

  it("opens sign-up with its page, and password checks only with the sign-in page", async () => {
    vi.doMock("@/lib/site", async (real) => ({
      ...(await real<typeof import("@/lib/site")>()),
      SIGN_UP_READY: true,
    }));
    try {
      const { route } = await load({ NODE_ENV: "production", E2E_DEV_PAGES: "" });
      expect((await signUp(route.POST)).status).toBe(200);
      const signIn = await route.POST(
        post("/sign-in/email", { email: "ada@example.com", password: PASSWORD }),
      );
      expect(signIn.status).toBe(404);
    } finally {
      vi.doUnmock("@/lib/site");
    }
  });

  it("never lets email code ship without the per-inbox limit", async () => {
    // The callbacks that email links (ROO-66, ROO-68) must call mayEmailLink first, in
    // whichever file of src/lib they live.
    const dir = path.join(process.cwd(), "src/lib");
    for (const name of (await readdir(dir)).filter((n) => n.endsWith(".ts"))) {
      const source = await readFile(path.join(dir, name), "utf8");
      if (
        /send(ResetPassword|VerificationEmail|ChangeEmail\w*|DeleteAccount\w*)\s*[:(]/.test(source)
      ) {
        expect(source, name).toMatch(/mayEmailLink\(/);
      }
    }
  });

  it("refuses a wrong password and accepts the right one", async () => {
    const { route } = await load();
    await signUp(route.POST);
    const wrong = await route.POST(
      post("/sign-in/email", { email: "ada@example.com", password: "not the password" }),
    );
    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie().some((c) => c.includes("session_token="))).toBe(false);
    const right = await route.POST(
      post("/sign-in/email", { email: "ADA@example.com", password: PASSWORD }),
    );
    expect(right.status).toBe(200);
    cookieFrom(right);
  });

  it("never takes the admin flag from a request", async () => {
    const { route } = await load();
    await route.POST(
      post("/sign-up/email", {
        name: "Mallory",
        email: "mallory@example.com",
        password: PASSWORD,
        isAdmin: true,
      }),
    );
    const found = await (await db()).select().from(users);
    expect(found.every((u) => !u.isAdmin)).toBe(true);
  });

  it("notes when the address is confirmed", async () => {
    const { route, auth } = await load();
    await signUp(route.POST);
    const [user] = await (await db()).select().from(users);
    const context = await (await auth()).$context;
    await context.internalAdapter.updateUser(user.id, { emailVerified: true });
    const read = async () =>
      (await (await db()).select().from(users).where(eq(users.id, user.id)))[0];
    const after = await read();
    expect(after.emailVerified).toBe(true);
    expect(after.emailVerifiedAt).toBeInstanceOf(Date);
    // A later update repeating the flag keeps the first date.
    const first = new Date("2026-01-01T00:00:00Z");
    await (await db()).update(users).set({ emailVerifiedAt: first });
    await context.internalAdapter.updateUser(user.id, { emailVerified: true, name: "Ada L" });
    expect((await read()).emailVerifiedAt).toEqual(first);
    // A new address not confirmed yet clears it.
    await context.internalAdapter.updateUser(user.id, { emailVerified: false });
    expect((await read()).emailVerifiedAt).toBeNull();
    // Signing in with Google repeats the address and the flag: the time stays.
    await (await db()).update(users).set({ emailVerified: true, emailVerifiedAt: first });
    await context.internalAdapter.updateUser(user.id, {
      email: "ada@example.com",
      emailVerified: true,
    });
    expect((await read()).emailVerifiedAt).toEqual(first);
  });

  it("doesn't renew a session from a page, which can't set the cookie", async () => {
    const { route, session } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    const soon = new Date(Date.now() + 60_000);
    await (await db()).update(sessions).set({ expiresAt: soon });
    expect(await session.userFrom(new Headers({ cookie }))).not.toBeNull();
    const [row] = await (await db()).select().from(sessions);
    expect(row.expiresAt).toEqual(soon);
  });

  it("keeps the session token in its HttpOnly cookie, out of every answer's body", async () => {
    const { route } = await load();
    const up = await signUp(route.POST);
    const cookie = cookieFrom(up);
    const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    expect(await up.text()).not.toContain(token);
    const signIn = await route.POST(
      post("/sign-in/email", { email: "ada@example.com", password: PASSWORD }),
    );
    const signInBody = await signIn.json();
    expect(signInBody.user.email).toBe("ada@example.com");
    expect(signInBody).not.toHaveProperty("token");
    const get = (path: string) =>
      route.GET(new Request(`${ORIGIN}/api/auth${path}`, { headers: { cookie } }));
    const session = await (await get("/get-session")).json();
    expect(session.user.email).toBe("ada@example.com");
    expect(session.session).not.toHaveProperty("token");
    const list = await (await get("/list-sessions")).json();
    expect(list).toHaveLength(2);
    for (const s of list) expect(s).not.toHaveProperty("token");
  });

  it("never hands a page Google's own tokens", async () => {
    const { route } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    for (const path of ["/get-access-token", "/refresh-token"]) {
      const res = await route.POST(post(path, { providerId: "google" }, "1.2.3.4", { cookie }));
      expect(res.status).toBe(404);
    }
  });

  it("signs out a request with no body at all", async () => {
    const { route, session } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    const out = await route.POST(
      new Request(`${ORIGIN}/api/auth/sign-out`, {
        method: "POST",
        headers: { cookie, origin: ORIGIN },
      }),
    );
    expect(out.status).toBe(200);
    expect(await session.userFrom(new Headers({ cookie }))).toBeNull();
  });

  it("stops the cookie working once signed out", async () => {
    const { route, session } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    const out = await route.POST(post("/sign-out", {}, "1.2.3.4", { cookie }));
    expect(out.status).toBe(200);
    expect(await session.userFrom(new Headers({ cookie }))).toBeNull();
  });
});

describe("reading the signed-in person", () => {
  it("knows a guest from a signed-in person, and reads the admin flag", async () => {
    const { route, session } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    expect(await session.userFrom(new Headers())).toBeNull();
    expect(await session.userFrom(new Headers({ cookie: "rootplate.session_token=forged" }))).toBe(
      null,
    );
    const me = await session.userFrom(new Headers({ cookie }));
    expect(me).toMatchObject({ email: "ada@example.com", name: "Ada", isAdmin: false });
    expect(me).not.toHaveProperty("token");

    await (await db()).update(users).set({ isAdmin: true });
    expect((await session.userFrom(new Headers({ cookie })))?.isAdmin).toBe(true);
  });

  it("refuses guests in a signed-in API with a 401", async () => {
    const { route, session } = await load();
    const guest = await session.signedInOnly(new Request(`${ORIGIN}/api/meals`));
    expect(guest.denied?.status).toBe(401);
    expect(await guest.denied?.json()).toEqual({ error: session.SIGN_IN_FIRST });

    const cookie = cookieFrom(await signUp(route.POST));
    const signedIn = await session.signedInOnly(
      new Request(`${ORIGIN}/api/meals`, { headers: { cookie } }),
    );
    expect(signedIn.denied).toBeUndefined();
    expect(signedIn.user?.email).toBe("ada@example.com");
  });

  it("sends a guest on a signed-in page to Sign in, to come back afterwards", async () => {
    const { session } = await load();
    await expect(session.requireUser("/meals?page=2")).rejects.toMatchObject({
      to: "/sign-in?next=%2Fmeals%3Fpage%3D2",
    });
  });

  it("sends a signed-in person opening Sign in on to Home, or back where they were", async () => {
    const { route, session } = await load();
    await expect(session.redirectIfSignedIn("/meals")).resolves.toBeUndefined(); // a guest
    headersMock.current = new Headers({ cookie: cookieFrom(await signUp(route.POST)) });
    await expect(session.requireUser("/meals")).resolves.toMatchObject({ name: "Ada" });
    await expect(session.redirectIfSignedIn(null)).rejects.toMatchObject({ to: "/home" });
    await expect(session.redirectIfSignedIn("/meals")).rejects.toMatchObject({ to: "/meals" });
    await expect(session.redirectIfSignedIn("//evil.example")).rejects.toMatchObject({
      to: "/home",
    });
  });
});

describe("rate limits", () => {
  const signIn = (
    POST: (req: Request) => Promise<Response>,
    ip: string,
    email = "ada@example.com",
    password = "guess",
    path = "/sign-in/email",
  ) => POST(post(path, { email, password }, ip));

  it("limits attempts per address", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_HOUR: "2" });
    expect((await signIn(route.POST, "9.9.9.9", "a@example.com")).status).toBe(401);
    expect((await signIn(route.POST, "9.9.9.9", "b@example.com")).status).toBe(401);
    const third = await signIn(route.POST, "9.9.9.9", "c@example.com");
    expect(third.status).toBe(429);
    expect(third.headers.get("Retry-After")).toBeTruthy();
    expect((await third.json()).error).toMatch(/too many attempts/i);
  });

  it("limits guesses at one person's password from one address, in any case", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR: "2" });
    expect((await signIn(route.POST, "1.1.1.1")).status).toBe(401);
    expect((await signIn(route.POST, "1.1.1.1", "Ada@Example.com")).status).toBe(401);
    expect((await signIn(route.POST, "1.1.1.1")).status).toBe(429);
    // Another person from the same address isn't held up by it.
    expect((await signIn(route.POST, "1.1.1.1", "bob@example.com")).status).toBe(401);
  });

  it("never lets someone elsewhere lock the person out", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR: "2" });
    await signUp(route.POST, "ada@example.com", "7.7.7.7");
    for (const ip of ["1.1.1.1", "1.1.1.1", "1.1.1.1", "2.2.2.2", "2.2.2.2", "2.2.2.2"]) {
      await signIn(route.POST, ip);
    }
    const own = await signIn(route.POST, "8.8.8.8", "ada@example.com", PASSWORD);
    expect(own.status).toBe(200);
  });

  it("counts however the path is written", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_HOUR: "1" });
    await signIn(route.POST, "4.4.4.4");
    for (const path of ["/sign-in/email/", "//sign-in//email", "/Sign-In/Email"]) {
      expect((await signIn(route.POST, "4.4.4.4", undefined, undefined, path)).status).toBe(429);
    }
  });

  it("lets the email code send at most 10 links an hour to one inbox", async () => {
    await load({ RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR: "2" });
    const { mayEmailLink } = await import("@/lib/rate-limit");
    expect(await mayEmailLink("ada@example.com")).toBe(true);
    expect(await mayEmailLink("ADA@example.com ")).toBe(true);
    expect(await mayEmailLink("ada@example.com")).toBe(false);
    expect(await mayEmailLink("bob@example.com")).toBe(true);
  });

  it("doesn't count reset requests per inbox at the door (the email code does)", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR: "1" });
    const reset = (ip: string) =>
      route.POST(post("/request-password-reset", { email: "ada@example.com" }, ip));
    // Reset emails come with ROO-68: until then Better Auth refuses, never a 429 here.
    for (const ip of ["1.1.1.1", "2.2.2.2", "3.3.3.3"]) expect((await reset(ip)).status).toBe(400);
  });

  it("stops sign-ups and emails from everyone past the app-wide cap, never signing in", async () => {
    const { route } = await load({ RATE_LIMIT_ALL_AUTH_PER_HOUR: "2" });
    await signUp(route.POST, "ada@example.com", "1.1.1.1");
    await signUp(route.POST, "bob@example.com", "2.2.2.2");
    const flood = await signUp(route.POST, "carol@example.com", "3.3.3.3");
    expect(flood.status).toBe(429);
    expect((await flood.json()).error).toMatch(/lots of requests/i);
    const own = await signIn(route.POST, "4.4.4.4", "ada@example.com", PASSWORD);
    expect(own.status).toBe(200);
  });

  it("counts password changes per account, wherever they come from", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_EMAIL_PER_HOUR: "2" });
    const cookie = cookieFrom(await signUp(route.POST, "ada@example.com", "7.7.7.7"));
    const change = (ip: string) =>
      route.POST(
        post(
          "/change-password",
          { currentPassword: "guess", newPassword: "another password" },
          ip,
          { cookie },
        ),
      );
    expect((await change("1.1.1.1")).status).not.toBe(429);
    expect((await change("2.2.2.2")).status).not.toBe(429);
    expect((await change("3.3.3.3")).status).toBe(429);
    // Checking the password shares the count: the same guess by another way.
    const verify = await route.POST(
      post("/verify-password", { password: "guess" }, "4.4.4.4", { cookie }),
    );
    expect(verify.status).toBe(429);
  });
  it("refuses an oversized body on any POST, counted or not", async () => {
    const { route } = await load();
    const cookie = cookieFrom(await signUp(route.POST));
    const big = await route.POST(
      post("/update-user", { name: "x".repeat(300 * 1024) }, "1.2.3.4", { cookie }),
    );
    expect(big.status).toBe(413);
    const [user] = await (await db()).select().from(users);
    expect(user.name).toBe("Ada");
  });

  it("counts sign-ups, and not signing out or signed-in account changes", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_HOUR: "1" });
    const cookie = cookieFrom(await signUp(route.POST, "ada@example.com", "5.5.5.5"));
    expect((await signUp(route.POST, "bob@example.com", "5.5.5.5")).status).toBe(429);
    const update = await route.POST(post("/update-user", { name: "Ada L" }, "5.5.5.5", { cookie }));
    expect(update.status).toBe(200);
    const out = await route.POST(post("/sign-out", {}, "5.5.5.5", { cookie }));
    expect(out.status).toBe(200);
  });

  it("takes JSON only, so the email count can't be dodged with another body", async () => {
    const { route } = await load();
    const form = new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN },
      body: "email=ada%40example.com&password=guess",
    });
    expect((await route.POST(form)).status).toBe(415);
  });

  it("doesn't count reading the session", async () => {
    const { route } = await load({ RATE_LIMIT_AUTH_PER_HOUR: "1" });
    for (let i = 0; i < 3; i++) {
      const res = await route.GET(new Request(`${ORIGIN}/api/auth/get-session`));
      expect(res.status).toBe(200);
    }
    expect(await (await db()).select().from(rateLimitHits)).toHaveLength(0);
  });
});
