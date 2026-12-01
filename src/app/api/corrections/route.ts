import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
  setCorrectionStatus,
} from "@/lib/corrections";
import { NameFixSchema } from "@/lib/schema";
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
  let saved = 0;
  let refused = 0;
  try {
    for (const f of parsed.data.fixes) {
      if (f.original.trim().toLowerCase() === f.corrected.trim().toLowerCase()) continue;
      const entry = await addCorrection({
        original: f.original.trim(),
        corrected: f.corrected.trim(),
        context: parsed.data.context?.trim() ?? "",
      });
      if (entry) saved++;
      else refused++;
    }
  } catch (err) {
    return errorResponse(err);
  }
  // The review queue is full: say so, so the app never thanks anyone for a dropped correction.
  if (refused > 0 && saved === 0) {
    return NextResponse.json(
      { error: "We can't take more corrections right now, so yours wasn't saved.", saved },
      { status: 503 },
    );
  }
  return NextResponse.json(refused > 0 ? { saved, refused } : { saved });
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
