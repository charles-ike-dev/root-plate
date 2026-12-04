import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeFood, asData } from "@/lib/analyze";
import { NameFixSchema } from "@/lib/schema";
import {
  callContext,
  errorResponse,
  missingKeyResponse,
  readForm,
  readImage,
} from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 120;

const MAX_TEXT = 2000;

/** A well-formed fix (two strings), whatever its names clean to. */
const isNameFixShape = (f: unknown) =>
  z.object({ original: z.string().max(500), corrected: z.string().max(500) }).safeParse(f).success;

/**
 * Full analysis. `text` is the meal description the user confirmed,
 * either a confirmed photo detection or one built from the questionnaire.
 */
export async function POST(req: Request) {
  const limited = await rateLimit(req, "analyze");
  if (limited) return limited;
  const noKey = missingKeyResponse();
  if (noKey) return noKey;

  const body = await readForm(req);
  if (!body.ok) return body.response;
  const { form } = body;

  // Cleaned as the prompt will have it, so text that is only block tags counts as empty.
  const text = asData(String(form.get("text") ?? "").slice(0, MAX_TEXT));
  const img = await readImage(form);
  if (!img.ok) return img.response;

  if (!text.trim() && !img.image) {
    return NextResponse.json(
      { error: "Add a photo or answer the questions about your meal." },
      { status: 400 },
    );
  }

  let nameFixes;
  const rawFixes = form.get("nameFixes");
  if (rawFixes) {
    let json: unknown;
    try {
      json = JSON.parse(String(rawFixes));
    } catch {
      json = null;
    }
    // A name that cleans to nothing (only emoji or symbols) is left out, not refused.
    const kept = Array.isArray(json)
      ? json.filter((f) => NameFixSchema.safeParse(f).success || !isNameFixShape(f))
      : json;
    const parsed = z.array(NameFixSchema).max(20).safeParse(kept);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid corrections." }, { status: 400 });
    }
    nameFixes = parsed.data;
  }

  try {
    const analysis = await analyzeFood(
      { text, image: img.image ?? undefined, nameFixes },
      callContext(req, form),
    );
    return NextResponse.json({ analysis });
  } catch (err) {
    return errorResponse(err);
  }
}
