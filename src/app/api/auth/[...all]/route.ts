import { NextResponse } from "next/server";
import { errorResponse, readBody } from "@/lib/api-helpers";
import { auth } from "@/lib/auth";
import { authRateLimit, countInboxEmail, inboxFull, type AuthRequestKind } from "@/lib/rate-limit";
import { userFrom, type SignedInUser } from "@/lib/session";

/**
 * Better Auth's endpoints (ROO-65 · 32, lib/auth.ts): /api/auth/sign-up/email,
 * /api/auth/sign-in/email, /api/auth/get-session, /api/auth/sign-out and the rest.
 *
 * The POSTs anyone can call to check a password or token, or to have an email sent, are
 * rate limited first (COUNTED, authRateLimit). They take JSON only, read here for the
 * email address they name, so no other body type can slip past that count. Everything
 * else needs a session already (Better Auth checks) or only reads: reading the session,
 * Google's return and email links aren't counted, nor are signed-in account changes
 * (each feature limits its own, per account).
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
  /**
   * It emails that address a link, limited per inbox (inboxFull): past it, this answer,
   * Better Auth's own for a sent link, and nothing is sent.
   */
  inbox?: Record<string, unknown>;
  /** It may email the signed-in person's current address instead: that inbox counts too. */
  inboxCurrent?: true;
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
  "/request-password-reset": {
    kind: "send",
    emailField: "email",
    inbox: {
      status: true,
      message: "If this email exists in our system, check your email for the reset link",
    },
  },
  "/send-verification-email": { kind: "send", emailField: "email", inbox: { status: true } },
  // A confirmed account's change is confirmed from its current address.
  "/change-email": {
    kind: "send",
    emailField: "newEmail",
    inbox: { status: true },
    inboxCurrent: true,
  },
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

export function GET(req: Request) {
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
  // Every body is read only up to MAX_JSON_BYTES (a larger one gets a 413 before it is
  // held in memory), counted or not: Better Auth would read any size. It gets the same
  // request back, rebuilt from those bytes.
  const read = await readBody(req);
  if (!read.ok) return read.response;
  // No body stays no body: an empty one would reach Better Auth as "" and fail its checks.
  const forwarded = new Request(req.url, {
    method: "POST",
    headers: req.headers,
    body: read.body.length ? read.body : undefined,
  });
  const counted = COUNTED[endpoint(req)];
  if (!counted) return handle(forwarded);
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type.trim())) {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  const email = counted.emailField ? stringField(read.body, counted.emailField) : undefined;
  let user: SignedInUser | null = null;
  if (counted.perAccount || counted.inboxCurrent) {
    try {
      user = await userFrom(req.headers);
    } catch (err) {
      return errorResponse(err);
    }
  }
  const account = counted.perAccount ? user?.id : undefined;
  const limited = await authRateLimit(req, counted.kind, { email, account });
  if (limited) return limited;
  const inboxes = counted.inbox
    ? [email, counted.inboxCurrent ? user?.email : undefined].filter((e): e is string => !!e)
    : [];
  for (const inbox of inboxes) {
    if (await inboxFull(inbox)) return NextResponse.json(counted.inbox);
  }
  const res = await handle(forwarded);
  // Only a link actually sent counts against the inbox.
  if (res.ok) for (const inbox of inboxes) await countInboxEmail(inbox);
  return res;
}
