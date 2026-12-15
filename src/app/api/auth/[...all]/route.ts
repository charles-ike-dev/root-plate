import { NextResponse } from "next/server";
import { errorResponse, readBody } from "@/lib/api-helpers";
import { auth } from "@/lib/auth";
import { authRateLimit, type AuthRequestKind } from "@/lib/rate-limit";
import { userFrom } from "@/lib/session";
import { SIGN_IN_READY, SIGN_UP_READY } from "@/lib/site";

/**
 * Better Auth's endpoints (ROO-65 · 32, lib/auth.ts): /api/auth/sign-up/email,
 * /api/auth/sign-in/email, /api/auth/get-session, /api/auth/sign-out and the rest.
 *
 * The POSTs anyone can call to check a password or token, or to have an email sent, are
 * rate limited first (COUNTED, authRateLimit). They take JSON only, read here for the
 * email address they name, so no other body type can slip past that count. Everything
 * else needs a session already (Better Auth checks) or only reads: reading the session,
 * Google's return and email links aren't counted, nor are signed-in account changes
 * (each feature limits its own, per account). Emailed links are limited per inbox where
 * they are sent (mayEmailLink, in the email callbacks), not here.
 *
 * No answer's body carries the session token (withoutTokens).
 */

const AUTH_BASE = "/api/auth";

type Counted = {
  kind: AuthRequestKind;
  /** The body field naming an email address. */
  emailField?: string;
  /** Counted per signed-in account too (it checks that person's password). */
  perAccount?: true;
  /** The page whose flag opens it in production, if not its kind's (see authLive). */
  page?: "sign-in";
};

/** The counted POSTs (see the top of this file). */
const COUNTED: Record<string, Counted> = {
  "/sign-in/email": { kind: "sign-in", emailField: "email" },
  // Starts Google's sign-in: no password, but each one stores a short-lived state row.
  "/sign-in/social": { kind: "sign-in" },
  "/reset-password": { kind: "sign-in" },
  "/change-password": { kind: "sign-in", perAccount: true },
  // Both answer whether a password is right: guessable with a stolen session otherwise.
  "/verify-password": { kind: "sign-in", perAccount: true },
  "/delete-user": { kind: "sign-in", perAccount: true },
  // Not per email: once the account exists, signing up with its address again fails.
  "/sign-up/email": { kind: "send" },
  // Asked for from the sign-in page, so it opens with the reset itself (SIGN_IN_READY).
  "/request-password-reset": { kind: "send", page: "sign-in" },
  "/send-verification-email": { kind: "send" },
  "/change-email": { kind: "send" },
};

async function handle(req: Request): Promise<Response> {
  try {
    return withoutTokens(await (await auth()).handler(req));
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * The session token stays in its HttpOnly cookie: Better Auth also puts it in the JSON
 * of sign-in, sign-up, get-session and list-sessions, where a script injected into the
 * page could read it and use the session from anywhere. Nothing here needs it (signing
 * out one other device, which Better Auth does by token, will need its own endpoint).
 */
async function withoutTokens(res: Response): Promise<Response> {
  if (!/^application\/json\b/i.test(res.headers.get("content-type") ?? "")) return res;
  const body: unknown = await res
    .clone()
    .json()
    .catch(() => undefined);
  if (body === undefined) return res;
  const strip = (value: unknown) => {
    if (value && typeof value === "object") delete (value as { token?: unknown }).token;
  };
  if (Array.isArray(body)) body.forEach(strip);
  else if (body && typeof body === "object") {
    strip(body);
    strip((body as { session?: unknown }).session);
  }
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(body), { status: res.status, headers });
}

/**
 * In production, the endpoints answer only once their page is live (lib/site.ts): those
 * that check a password or token (`sign-in`) with SIGN_IN_READY, as no password may be
 * tried while addresses can still be faked (ROO-132, which the sign-in page waits for);
 * sign-up and email links (`send`) with SIGN_UP_READY, so nobody takes an address before
 * its owner; the rest (reading the session, signing out) with either. Development and the
 * browser tests' build have them all.
 */
function authLive(counted?: Counted): boolean {
  if (process.env.NODE_ENV !== "production" || process.env.E2E_DEV_PAGES === "1") return true;
  if (counted?.page === "sign-in" || counted?.kind === "sign-in") return SIGN_IN_READY;
  if (counted?.kind === "send") return SIGN_UP_READY;
  return SIGN_IN_READY || SIGN_UP_READY;
}

const notYet = () => NextResponse.json({ error: "Not found." }, { status: 404 });

export function GET(req: Request) {
  // An emailed link opens with the request that sends it: a reset's with the reset, a
  // confirmation's with sign-up.
  const path = endpoint(req);
  const opens = path.startsWith("/reset-password/")
    ? COUNTED["/reset-password"]
    : path === "/verify-email"
      ? COUNTED["/send-verification-email"]
      : undefined;
  if (!authLive(opens)) return notYet();
  return handle(req);
}

/** The endpoint a path reaches, as COUNTED names it, however it's written (`//x/`, case). */
function endpoint(req: Request): string {
  const path = new URL(req.url).pathname.slice(AUTH_BASE.length);
  return `/${path.split("/").filter(Boolean).join("/")}`.toLowerCase();
}

/** A JSON body's field, if the body is JSON and the field a string. */
function stringField(body: Uint8Array, field: string): string | undefined {
  try {
    const value = (JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown> | null)?.[
      field
    ];
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(req: Request) {
  const counted = COUNTED[endpoint(req)];
  if (!authLive(counted)) return notYet();
  // Every body is read only up to MAX_JSON_BYTES (a larger one gets a 413 before it is
  // held in memory), counted or not: Better Auth would read any size. It gets the same
  // request back, rebuilt from those bytes.
  let read: Awaited<ReturnType<typeof readBody>>;
  try {
    read = await readBody(req);
  } catch {
    // The connection dropped while sending the body.
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!read.ok) return read.response;
  // No body stays no body: an empty one would reach Better Auth as "" and fail its checks.
  const forwarded = new Request(req.url, {
    method: "POST",
    headers: req.headers,
    body: read.body.length ? read.body : undefined,
  });
  if (!counted) return handle(forwarded);
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type.trim())) {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  const email = counted.emailField ? stringField(read.body, counted.emailField) : undefined;
  let account: string | undefined;
  // Read as Better Auth reads it (never guessed from the cookie's spelling): it checks the
  // cookie's signature before it asks the database.
  if (counted.perAccount) {
    try {
      account = (await userFrom(req.headers))?.id;
    } catch (err) {
      return errorResponse(err);
    }
  }
  const limited = await authRateLimit(req, counted.kind, { email, account });
  if (limited) return limited;
  return handle(forwarded);
}
