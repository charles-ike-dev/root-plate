import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
  sameFood,
  setCorrectionStatus,
} from "@/lib/corrections";
import { NameFixSchema, stripControl, stripControlButLines, type FixResult } from "@/lib/schema";
import { adminOnly } from "@/lib/admin";
import { rateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-helpers";

/** Admin: list every correction, newest first. */
export async function GET(req: Request) {
  const denied = adminOnly(req);
  if (denied) return denied;
  try {
    const all = await listCorrections();
    return NextResponse.json({ corrections: all.reverse() });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * Whether a database error is about the row being saved (bad data, a constraint, an
 * exception a rule raised: SQLSTATE classes 22, 23 and P0) rather than the database
 * itself (unreachable, timed out, missing table), after which nothing else would save.
 */
function aboutOneRow(err: unknown) {
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const code = typeof e.cause?.code === "string" ? e.cause.code : e.code;
  return typeof code === "string" && /^(22|23|P0)[0-9A-Z]{3}$/.test(code);
}

const PostBody = z.object({
  fixes: z.array(NameFixSchema).min(1).max(20),
  context: z.string().max(2000).optional(),
});

/** Anyone: submit corrections. They wait for admin approval before Claude sees them. */
export async function POST(req: Request) {
  const limited = rateLimit(req, "corrections");
  if (limited) return limited;
  const parsed = PostBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid correction." }, { status: 400 });
  }
  // One result per fix, in order, so the app knows exactly which were saved.
  const results: FixResult[] = [];
  let firstError: unknown = null;
  // Control characters go before saving (a NUL would make Postgres refuse the row); a
  // name Claude gave with a tab in it still saves.
  const clean = stripControl;
  let databaseDown = false;
  const context = stripControlButLines(parsed.data.context ?? "");
  // A name that was only control characters is no name: a malformed request.
  if (parsed.data.fixes.some((f) => !clean(f.original) || !clean(f.corrected))) {
    return NextResponse.json({ error: "Invalid correction." }, { status: 400 });
  }
  for (const f of parsed.data.fixes) {
    const original = clean(f.original);
    const corrected = clean(f.corrected);
    if (sameFood(original, corrected)) {
      results.push("same");
      continue;
    }
    // After the database itself failed (not one row) the rest fail at once: an unreachable
    // database would otherwise cost every remaining fix its own timeout.
    if (databaseDown) {
      results.push("failed");
      continue;
    }
    try {
      const entry = await addCorrection({ original, corrected, context });
      results.push(entry ? "saved" : "refused");
    } catch (err) {
      firstError ??= err;
      databaseDown = !aboutOneRow(err);
      results.push("failed");
    }
  }
  const saved = results.filter((r) => r === "saved").length;
  const notSaved = results.filter((r) => r === "refused" || r === "failed").length;
  if (saved === 0 && results.includes("failed")) return errorResponse(firstError);
  // The review queue is full: say so, so the app never thanks anyone for a dropped correction.
  if (saved === 0 && notSaved > 0) {
    return NextResponse.json(
      { error: "We can't take more corrections right now, so yours wasn't saved.", saved },
      { status: 503 },
    );
  }
  if (firstError) console.error("Some corrections could not be saved:", firstError);
  return NextResponse.json({ saved, ...(notSaved > 0 && { refused: notSaved }), results });
}

const PatchBody = z.object({ status: z.enum(["pending", "approved"]) });

/** Admin: approve a correction (or move it back to pending). */
export async function PATCH(req: Request) {
  const denied = adminOnly(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id");
  const parsed = PatchBody.safeParse(await req.json().catch(() => null));
  if (!id || !parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const ok = await setCorrectionStatus(id, parsed.data.status);
    return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Admin: delete a correction. */
export async function DELETE(req: Request) {
  const denied = adminOnly(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
  try {
    const ok = await deleteCorrection(id);
    return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
  } catch (err) {
    return errorResponse(err);
  }
}
