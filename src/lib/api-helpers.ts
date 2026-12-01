import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { AnalysisError, ALLOWED_IMAGE_TYPES, type ImageType } from "./analyze";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function missingKeyResponse() {
  if (process.env.ANTHROPIC_API_KEY) return null;
  return NextResponse.json(
    { error: "The server has no ANTHROPIC_API_KEY. Add it to .env.local and restart." },
    { status: 500 },
  );
}

/** Reads the optional "image" field of a form and validates it. */
export async function readImage(
  form: FormData,
): Promise<
  | { ok: true; image: { data: string; mediaType: ImageType } | null }
  | { ok: false; response: NextResponse }
> {
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { ok: true, image: null };
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as ImageType)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Use a JPEG, PNG, WebP or GIF image." },
        { status: 400 },
      ),
    };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Image must be 5 MB or smaller." }, { status: 400 }),
    };
  }
  return {
    ok: true,
    image: {
      data: Buffer.from(await file.arrayBuffer()).toString("base64"),
      mediaType: file.type as ImageType,
    },
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof AnalysisError) {
    return NextResponse.json({ error: err.message }, { status: 422 });
  }
  if (err instanceof Anthropic.AuthenticationError) {
    console.error(err);
    return NextResponse.json(
      { error: "Server is missing a valid ANTHROPIC_API_KEY." },
      { status: 500 },
    );
  }
  if (err instanceof Anthropic.RateLimitError) {
    return NextResponse.json(
      { error: "Too many requests right now. Try again in a minute." },
      { status: 429 },
    );
  }
  if (err instanceof Anthropic.APIError) {
    console.error(err);
    return NextResponse.json(
      { error: "The AI service had a problem. Please try again." },
      { status: 502 },
    );
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
