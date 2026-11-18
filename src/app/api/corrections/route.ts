import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
} from "@/lib/corrections";
import { NameFixSchema } from "@/lib/schema";


export async function GET() {
  const all = await listCorrections();
  return NextResponse.json({ corrections: all.reverse() });
}

const PostBody = z.object({
  fixes: z.array(NameFixSchema).min(1).max(20),
  context: z.string().max(2000).optional(),
});

export async function POST(req: Request) {
  const parsed = PostBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid correction." }, { status: 400 });
  }
  const saved = [];
  for (const f of parsed.data.fixes) {
    if (f.original.trim().toLowerCase() === f.corrected.trim().toLowerCase()) continue;
    saved.push(
      await addCorrection({
        original: f.original.trim(),
        corrected: f.corrected.trim(),
        context: parsed.data.context?.trim() ?? "",
      }),
    );
  }
  return NextResponse.json({ saved });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
  const ok = await deleteCorrection(id);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
