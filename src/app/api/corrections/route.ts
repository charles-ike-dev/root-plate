import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
  sameFood,
  setCorrectionStatus,
} from "@/lib/corrections";
import { isConnectionError, isTimeoutError } from "@/db/limited";
import { NameFixSchema, stripControlButLines, type FixResult } from "@/lib/schema";
import { adminOnly } from "@/lib/admin";
import { rateLimit } from "@/lib/rate-limit";
import { errorResponse, readJson } from "@/lib/api-helpers";

/** Admin: list every correction, newest first. */
export async function GET(req: Request) {
  const denied = await adminOnly(req);
  if (denied) return denied;
  try {
    const all = await listCorrections();
    return NextResponse.json({ corrections: all.reverse() });
  } catch (err) {
    return errorResponse(err);
  }
}

/** A fix as sent; its names are cleaned one by one (NameFixSchema), so one bad name never costs the others. */
const RawFix = z.object({ original: z.string().max(1000), corrected: z.string().max(1000) });

const PostBody = z.object({
  fixes: z.array(RawFix).min(1).max(20),
  // Cut, not refused: it is only stored for the admin (the prompt uses its first 200).
  context: z
    .string()
    .max(20_000)
    .transform((s) => Array.from(s).slice(0, 2000).join(""))
    .optional(),
});

/** Anyone: submit corrections. They wait for admin approval before Claude sees them. */
export async function POST(req: Request) {
  const limited = await rateLimit(req, "corrections");
  if (limited) return limited;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = PostBody.safeParse(body.json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid correction." }, { status: 400 });
  }
  // One result per fix, in order, so the app knows exactly which were saved.
  const results: FixResult[] = [];
  let firstError: unknown = null;
  let databaseDown = false;
  const context = stripControlButLines(parsed.data.context ?? "");
  // Names are cleaned to food-name characters (ROO-135). One left empty (only emoji or
  // symbols) is refused on its own; a request with no usable name at all is malformed.
  const fixes = parsed.data.fixes.map((f) => NameFixSchema.safeParse(f));
  if (fixes.every((f) => !f.success)) {
    return NextResponse.json({ error: "Invalid correction." }, { status: 400 });
  }
  let unusable = 0;
  for (const fix of fixes) {
    if (!fix.success) {
      unusable++;
      results.push("refused");
      continue;
    }
    const { original, corrected } = fix.data;
    if (sameFood(original, corrected)) {
      results.push("same");
      continue;
    }
    // Once the database can't be reached (not one statement failing) the rest fail at once: an
    // unreachable database would otherwise cost every remaining fix its own timeout.
    if (databaseDown) {
      results.push("failed");
      continue;
    }
    try {
      const entry = await addCorrection({ original, corrected, context });
      results.push(entry ? "saved" : "refused");
    } catch (err) {
      firstError ??= err;
      // A timeout means the shared lock or the database is stuck: the rest would wait too.
      databaseDown = isConnectionError(err) || isTimeoutError(err);
      results.push("failed");
    }
  }
  const saved = results.filter((r) => r === "saved").length;
  // Not saved for want of room or a database (an unusable name is neither).
  const notSaved = results.filter((r) => r === "refused" || r === "failed").length - unusable;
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
  const denied = await adminOnly(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id");
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = PatchBody.safeParse(body.json);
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
  const denied = await adminOnly(req);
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
