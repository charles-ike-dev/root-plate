import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

/**
 * Admin access for reviewing corrections. Set ADMIN_TOKEN in the environment;
 * the corrections page asks for it and sends it as the x-admin-token header.
 * Without ADMIN_TOKEN, admin actions are allowed in development only.
 */
export function isAdmin(req: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return process.env.NODE_ENV !== "production";
  const given = req.headers.get("x-admin-token") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(given), hash(token));
}

export function adminOnly(req: Request): NextResponse | null {
  if (isAdmin(req)) return null;
  return NextResponse.json({ error: "Admin key required." }, { status: 401 });
}
