import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/admin";
import { health } from "@/lib/health";

/**
 * The health check (ROO-122): 200 `{ ok: true }` when every required setting is there
 * and the database answers, else 503 `{ ok: false }`. With the admin key (x-admin-token)
 * it is checked afresh and lists the problems. No rate limit: counting each check would
 * write a row, while the report itself is reused for 30 s (lib/health.ts).
 */
export async function GET(req: Request) {
  const asAdmin = !!req.headers.get("x-admin-token"); // an empty one: the public check
  if (asAdmin) {
    const denied = await adminOnly(req);
    if (denied) return denied;
  }
  const report = await health(asAdmin);
  return NextResponse.json(asAdmin ? report : { ok: report.ok }, {
    status: report.ok ? 200 : 503,
  });
}
