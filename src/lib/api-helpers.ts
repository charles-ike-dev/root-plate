import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { AnalysisError, type CallContext } from "./analyze";
import { visitorKey } from "./ai-usage";
import { clientId } from "./rate-limit";
import { sniffImageType, stripImageMetadata } from "./image-bytes";
import { MAX_IMAGE_BYTES, PHOTO_ERRORS, photoProblem, type ImageType } from "./photo-rules";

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

/** A form's largest size: one photo under the limit, plus its text fields. */
export const MAX_FORM_BYTES = MAX_IMAGE_BYTES + 256 * 1024;
/**
 * A JSON body's largest size: above what the corrections schema accepts (20 pairs of
 * names up to 1000 characters and a context cut to 2000), even with every character
 * sent as a 6-byte escape.
 */
export const MAX_JSON_BYTES = 256 * 1024;

type Refused = { ok: false; response: NextResponse };
const tooLarge = (error: string): Refused => ({
  ok: false,
  response: NextResponse.json({ error }, { status: 413 }),
});

/**
 * A request's body, read only up to `max` bytes (ROO-135): a body declared larger is
 * refused before any of it is read, and one that turns out larger is cut off as soon as
 * it passes the limit, so a huge upload never sits in memory. Null when too large.
 */
async function readCapped(req: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await req.body?.cancel().catch(() => {});
    return null;
  }
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    body.set(c, at);
    at += c.length;
  }
  return body;
}

/** A form body, refused (413) past MAX_FORM_BYTES or (400) when it isn't a form. */
export async function readForm(req: Request): Promise<{ ok: true; form: FormData } | Refused> {
  const body = await readCapped(req, MAX_FORM_BYTES);
  if (!body) return tooLarge("That request is too large. Photos must be under 5 MB.");
  try {
    const type = req.headers.get("content-type") ?? "";
    const form = await new Response(body, { headers: { "Content-Type": type } }).formData();
    return { ok: true, form };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid request." }, { status: 400 }),
    };
  }
}

/**
 * A body's bytes, whatever its type, refused (413) past `max`: for a route that passes
 * the request on (app/api/auth), rebuilt from these bytes. Read the request itself, never
 * a clone: cancelling one branch of a cloned body waits for the other.
 */
export async function readBody(
  req: Request,
  max = MAX_JSON_BYTES,
): Promise<{ ok: true; body: Uint8Array<ArrayBuffer> } | Refused> {
  const body = await readCapped(req, max);
  if (!body) return tooLarge("That request is too large.");
  return { ok: true, body };
}

/** A JSON body (null when it isn't JSON), refused (413) past MAX_JSON_BYTES. */
export async function readJson(req: Request): Promise<{ ok: true; json: unknown } | Refused> {
  const body = await readCapped(req, MAX_JSON_BYTES);
  if (!body) return tooLarge("That request is too large.");
  try {
    return { ok: true, json: JSON.parse(new TextDecoder().decode(body)) };
  } catch {
    return { ok: true, json: null };
  }
}

/**
 * Reads the optional "image" field of a form and validates it: its size, and its type
 * from its first bytes (the reported type is only the file's name). Its metadata
 * (location, camera) is removed before it goes anywhere.
 */
export async function readImage(
  form: FormData,
): Promise<{ ok: true; image: { data: string; mediaType: ImageType } | null } | Refused> {
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { ok: true, image: null };
  const refuse = (error: string): Refused => ({
    ok: false,
    response: NextResponse.json({ error }, { status: 400 }),
  });
  const problem = photoProblem(file);
  if (problem) return refuse(problem);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  // A photo whose metadata can't be removed is refused, never sent with it.
  const clean = type && stripImageMetadata(bytes, type);
  if (!type || !clean) return refuse(PHOTO_ERRORS.unreadable);
  return {
    ok: true,
    image: {
      data: Buffer.from(clean).toString("base64"),
      mediaType: type,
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
