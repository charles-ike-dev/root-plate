import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api-helpers";
import { auth } from "@/lib/auth";
import { authRateLimit, type AuthRequestKind } from "@/lib/rate-limit";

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

/** The counted POSTs: what each does, and the body field naming an email address. */
const COUNTED: Record<string, { kind: AuthRequestKind; emailField?: string }> = {
  "/sign-in/email": { kind: "sign-in", emailField: "email" },
  // Starts Google's sign-in: no password, but each one stores a short-lived state row.
  "/sign-in/social": { kind: "sign-in" },
  "/reset-password": { kind: "sign-in" },
  "/change-password": { kind: "sign-in" },
  "/sign-up/email": { kind: "send", emailField: "email" },
  "/request-password-reset": { kind: "send", emailField: "email" },
  "/send-verification-email": { kind: "send", emailField: "email" },
  "/change-email": { kind: "send", emailField: "newEmail" },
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

export async function POST(req: Request) {
  const counted = COUNTED[endpoint(req)];
  if (!counted) return handle(req);
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type.trim())) {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  const read = await readJson(req.clone());
  if (!read.ok) return read.response;
  const email = counted.emailField
    ? (read.json as Record<string, unknown> | null)?.[counted.emailField]
    : undefined;
  const limited = await authRateLimit(
    req,
    counted.kind,
    typeof email === "string" ? email : undefined,
  );
  if (limited) return limited;
  return handle(req);
}
