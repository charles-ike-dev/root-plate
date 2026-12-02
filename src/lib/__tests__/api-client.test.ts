import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  GENERIC_ERROR,
  NETWORK_ERROR,
  analyzeMeal,
  describePhoto,
  isAbort,
  sendCorrections,
} from "@/lib/api-client";

function reply(status: number, body: unknown) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return vi.fn(async () => new Response(text, { status }));
}

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends the photo as form data and returns the detection", async () => {
    const detection = { isFood: true, foods: [], description: "Soup." };
    const fetch = reply(200, { detection });
    vi.stubGlobal("fetch", fetch);
    const photo = new File(["x"], "meal.jpg", { type: "image/jpeg" });
    await expect(describePhoto(photo)).resolves.toEqual(detection);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/describe");
    expect((init.body as FormData).get("image")).toBeInstanceOf(File);
  });

  it("sends name fixes as JSON inside the analysis form, and leaves out a missing photo", async () => {
    const fetch = reply(200, { analysis: { notFood: true, foods: [] } });
    vi.stubGlobal("fetch", fetch);
    const fixes = [{ original: "Soup", corrected: "Harira" }];
    await analyzeMeal({ text: "Soup.", image: null, nameFixes: fixes });
    const form = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData;
    expect(form.get("text")).toBe("Soup.");
    expect(form.get("image")).toBeNull();
    expect(JSON.parse(form.get("nameFixes") as string)).toEqual(fixes);
  });

  it("posts corrections as JSON", async () => {
    const fetch = reply(200, { saved: 1 });
    vi.stubGlobal("fetch", fetch);
    await expect(sendCorrections({ fixes: [], context: "x" })).resolves.toEqual({ saved: 1 });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("throws the route's message with the status", async () => {
    vi.stubGlobal("fetch", reply(429, { error: "Too many analyses." }));
    const err = await analyzeMeal({ text: "x" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: "Too many analyses.", status: 429 });
  });

  it("shows the generic message for a page that isn't JSON", async () => {
    vi.stubGlobal("fetch", reply(502, "<html>Bad gateway</html>"));
    await expect(analyzeMeal({ text: "x" })).rejects.toMatchObject({ message: GENERIC_ERROR });
  });

  it("a cancel while the answer is still arriving stays a cancel, not an error", async () => {
    const abort = new DOMException("stop", "AbortError");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, json: () => Promise.reject(abort) })),
    );
    const controller = new AbortController();
    controller.abort();
    const err = await analyzeMeal({ text: "x" }, controller.signal).catch((e) => e);
    expect(isAbort(err)).toBe(true);
  });

  it("treats a 200 reply without a result as an error", async () => {
    vi.stubGlobal("fetch", reply(200, {}));
    await expect(analyzeMeal({ text: "x" })).rejects.toMatchObject({ message: GENERIC_ERROR });
    vi.stubGlobal("fetch", reply(200, { detection: { isFood: true } }));
    const photo = new File(["x"], "meal.jpg", { type: "image/jpeg" });
    await expect(describePhoto(photo)).rejects.toMatchObject({ message: GENERIC_ERROR });
  });

  it("turns a network failure into the app's own message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(analyzeMeal({ text: "x" })).rejects.toMatchObject({
      message: NETWORK_ERROR,
      status: 0,
    });
  });

  it("tells a cancelled request apart from a failed one", () => {
    expect(isAbort(new DOMException("stop", "AbortError"))).toBe(true);
    expect(isAbort(new ApiError("x", 500))).toBe(false);
  });
});
