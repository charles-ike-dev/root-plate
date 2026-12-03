import type { Analysis, Detection, FixResult, NameFix } from "./schema";

/**
 * The browser's client for the app's own API routes. Every call throws an `ApiError`
 * carrying the route's public message, so screens can show it as it is.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const GENERIC_ERROR = "Something went wrong.";
export const NETWORK_ERROR = "We couldn't connect. Check your connection and try again.";

/** True when a request was cancelled on purpose (say, the person pressed Back). */
export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

async function post<T>(url: string, body: FormData | object, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    signal,
    ...(body instanceof FormData
      ? { body }
      : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  }).catch((e) => {
    // Offline or unreachable: the browser's own text ("Failed to fetch") means nothing.
    if (isAbort(e)) throw e;
    throw new ApiError(NETWORK_ERROR, 0);
  });
  // A proxy or crash page can answer with HTML: show the generic message, not a parse error.
  // A cancel while the body is still arriving is still a cancel, not an error.
  const data = (await res.json().catch((e) => {
    if (signal?.aborted) throw e;
    return null;
  })) as { error?: unknown } | null;
  if (!res.ok || !data) {
    const message = typeof data?.error === "string" ? data.error : GENERIC_ERROR;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

/**
 * A 200 reply without the expected body (say, from a proxy) is an error, not a result:
 * the screens rely on at least the list of foods.
 */
function expectFoods<T extends { foods: unknown }>(value: T | undefined): T {
  if (!value || !Array.isArray(value.foods)) throw new ApiError(GENERIC_ERROR, 200);
  return value;
}

/**
 * Quick photo check: is there food, and what does it look like? `mealId` (the flow's
 * id) lets the server add up what one meal cost.
 */
export async function describePhoto(
  image: File,
  signal?: AbortSignal,
  mealId?: string | null,
): Promise<Detection> {
  const form = new FormData();
  form.set("image", image);
  if (mealId) form.set("mealId", mealId);
  const { detection } = await post<{ detection?: Detection }>("/api/describe", form, signal);
  return expectFoods(detection);
}

/** The full analysis of a description, with the photo and corrected names if any. */
export async function analyzeMeal(
  {
    text,
    image,
    nameFixes,
    mealId,
  }: { text: string; image?: File | null; nameFixes?: NameFix[]; mealId?: string | null },
  signal?: AbortSignal,
): Promise<Analysis> {
  const form = new FormData();
  form.set("text", text);
  if (mealId) form.set("mealId", mealId);
  if (image) form.set("image", image);
  if (nameFixes?.length) form.set("nameFixes", JSON.stringify(nameFixes));
  const { analysis } = await post<{ analysis?: Analysis }>("/api/analyze", form, signal);
  return expectFoods(analysis);
}

export type CorrectionsReply = { saved: number; refused?: number; results?: FixResult[] };

/** Sends corrected food names for review. */
export function sendCorrections(body: { fixes: NameFix[]; context: string }, signal?: AbortSignal) {
  return post<CorrectionsReply>("/api/corrections", body, signal);
}
