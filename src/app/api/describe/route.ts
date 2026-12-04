import { NextResponse } from "next/server";
import { detectFood } from "@/lib/analyze";
import { callContext, errorResponse, missingKeyResponse, readImage } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

/** Quick look at a photo: what food is it? The user confirms before analysis. */
export async function POST(req: Request) {
  const limited = await rateLimit(req, "describe");
  if (limited) return limited;
  const noKey = missingKeyResponse();
  if (noKey) return noKey;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const img = await readImage(form);
  if (!img.ok) return img.response;
  if (!img.image) {
    return NextResponse.json({ error: "Add a photo of your meal." }, { status: 400 });
  }
  try {
    return NextResponse.json({
      detection: await detectFood(img.image, callContext(req, form)),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
