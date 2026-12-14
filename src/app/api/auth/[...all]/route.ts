import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api-helpers";
import { auth } from "@/lib/auth";
import { authRateLimit } from "@/lib/rate-limit";

/**
 * Better Auth's endpoints (ROO-65 · 32, lib/auth.ts): /api/auth/sign-up/email,
 * /api/auth/sign-in/email, /api/auth/get-session, /api/auth/sign-out and the rest.
 *
 * Every POST but signing out (signing in or up, password and email links) is rate
 * limited first, per address and per email address named (authRateLimit). Those take
 * JSON only, read here to find the email, so no other body type can slip past that count.
 * GETs (reading the session, Google's return, an email's link) aren't counted.
 *
 * No answer's body carries the session token (withoutTokens).
 */

const AUTH_BASE = "/api/auth";
const UNCOUNTED = new Set(["/sign-out"]);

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
 * page could read it and use the session from anywhere. Nothing here needs it.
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

export async function POST(req: Request) {
  const path = new URL(req.url).pathname.slice(AUTH_BASE.length);
  if (UNCOUNTED.has(path)) return handle(req);
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type.trim())) {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  const read = await readJson(req.clone());
  if (!read.ok) return read.response;
  const email = (read.json as { email?: unknown } | null)?.email;
  const limited = await authRateLimit(req, typeof email === "string" ? email : undefined);
  if (limited) return limited;
  return handle(req);
}
