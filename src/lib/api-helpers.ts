import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { AnalysisError, type CallContext } from "./analyze";
import { visitorKey } from "./ai-usage";
import { clientId } from "./rate-limit";
import { photoProblem, type ImageType } from "./photo-rules";

/** What visitors see when the server can't reach the AI. Details go to the log only. */
export const UNAVAILABLE = "Analysis is unavailable right now. Please try again later.";

let missingKeyLogged = false;

export function missingKeyResponse() {
  if (process.env.ANTHROPIC_API_KEY) return null;
  if (!missingKeyLogged) {
    missingKeyLogged = true;
    console.error("ANTHROPIC_API_KEY is not set. Add it to .env.local (or the host's settings).");
  }
  return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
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
  const problem = photoProblem(file);
  if (problem) {
    return { ok: false, response: NextResponse.json({ error: problem }, { status: 400 }) };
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
    console.error("The Anthropic API rejected ANTHROPIC_API_KEY:", err);
    return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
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

/** A meal id from the browser: short letters, digits, dashes and underscores only. */
const MEAL_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Who an AI call is for, for its usage record: the meal the browser says it belongs to
 * (ignored unless it looks like an id) and a pseudonymous key for the visitor.
 */
export function callContext(req: Request, form: FormData): CallContext {
  const mealId = String(form.get("mealId") ?? "");
  return {
    mealId: MEAL_ID.test(mealId) ? mealId : null,
    visitor: visitorKey(clientId(req)),
  };
}
