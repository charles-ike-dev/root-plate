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

/** Admin: list every correction, newest first. */
export async function GET(req: Request) {
  const denied = adminOnly(req);
  if (denied) return denied;
  const all = await listCorrections();
  return NextResponse.json({ corrections: all.reverse() });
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
  for (const f of parsed.data.fixes) {
    if (f.original.trim().toLowerCase() === f.corrected.trim().toLowerCase()) continue;
    const entry = await addCorrection({
      original: f.original.trim(),
      corrected: f.corrected.trim(),
      context: parsed.data.context?.trim() ?? "",
    });
    if (entry) saved++;
  }
  return NextResponse.json({ saved });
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
  const ok = await setCorrectionStatus(id, parsed.data.status);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}

/** Admin: delete a correction. */
export async function DELETE(req: Request) {
  const denied = adminOnly(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
  const ok = await deleteCorrection(id);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
