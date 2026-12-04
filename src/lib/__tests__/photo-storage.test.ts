import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "11111111-1111-4111-8111-111111111111";
const MEAL = "22222222-2222-4222-8222-222222222222";
const jpeg = (n: number) => ({
  bytes: new Uint8Array([0xff, 0xd8, n]),
  type: "image/jpeg" as const,
});

const thumb = (n: number) => new Uint8Array([0xff, 0xd8, n]);

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-photos-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("ADMIN_TOKEN", "photo-tests-admin-key-0123456789abcdef");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const load = async () => {
  vi.resetModules();
  return import("@/lib/photo-storage");
};
const serve = async (url: string) => {
  const { GET } = await import("@/app/api/photos/[token]/route");
  const token = url.slice("/api/photos/".length);
  return GET(new Request(`http://test${url}`), { params: Promise.resolve({ token }) });
};

describe("meal photos on this machine (development)", () => {
  it("stores a photo and its thumbnail, shown only through a signed link", async () => {
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    expect(at).toBe(`meals/${USER}/${MEAL}/photo.jpg`);
    const res = await serve(await photos.photoUrl(at));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0xff, 0xd8, 1]);
    const small = await serve(await photos.photoUrl(photos.thumbPathOf(at)));
    expect([...new Uint8Array(await small.arrayBuffer())]).toEqual([0xff, 0xd8, 2]);
  });

  it("refuses a link that's forged, changed or expired, and any path but a meal photo", async () => {
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const url = await photos.photoUrl(at, 60);
    const last = url.at(-1) === "A" ? "B" : "A";
    expect((await serve(`${url.slice(0, -1)}${last}`)).status).toBe(404); // a changed signature
    expect((await serve(`${url}.extra`)).status).toBe(404); // anything added
    const other = photos.signLocal(`meals/${USER}/${MEAL}/photo.jpg`, Date.now() - 1);
    expect((await serve(`/api/photos/${other}`)).status).toBe(404); // expired
    expect(
      photos.verifyLocal(photos.signLocal("../../.env.local", Date.now() + 60_000)),
    ).toBeNull();
    expect(() => photos.photoPath("../x", MEAL, "image/jpeg")).toThrow();
    // An empty meal id never stands for "all of this person's photos".
    await expect(photos.deleteMealPhotos(USER, "")).rejects.toThrow();
    expect((await serve(await photos.photoUrl(at))).status).toBe(200);
  });

  it("deletes a meal's photos, or everything a person has", async () => {
    const photos = await load();
    const other = "33333333-3333-4333-8333-333333333333";
    const first = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const second = await photos.saveMealPhoto(USER, other, jpeg(3), thumb(4));
    await photos.deleteMealPhotos(USER, MEAL);
    expect((await serve(await photos.photoUrl(first))).status).toBe(404);
    expect((await serve(await photos.photoUrl(second))).status).toBe(200);
    await photos.deleteUserPhotos(USER);
    expect((await serve(await photos.photoUrl(second))).status).toBe(404);
  });

  it("replaces a meal's photo saved again in another type, and its thumbnail", async () => {
    const photos = await load();
    const jpg = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const png = await photos.saveMealPhoto(
      USER,
      MEAL,
      { bytes: new Uint8Array([0x89, 0x50]), type: "image/png" },
      thumb(3),
    );
    expect(png).toBe(`meals/${USER}/${MEAL}/photo.png`);
    expect(photos.thumbPathOf(png)).toBe(`meals/${USER}/${MEAL}/thumb.jpg`);
    expect((await serve(await photos.photoUrl(jpg))).status).toBe(404);
    const t = await serve(await photos.photoUrl(photos.thumbPathOf(png)));
    expect([...new Uint8Array(await t.arrayBuffer())]).toEqual([0xff, 0xd8, 3]);
  });

  it("keeps guest photos off the server (a setting)", async () => {
    expect((await load()).GUEST_PHOTO_RETENTION_HOURS).toBe(0);
  });
});

describe("meal photos in Supabase Storage", () => {
  type Call = { url: string; method: string; body: string };
  /** A fake Storage API: `files` per folder prefix, and an optional failing upload. */
  const fakeStorage = (
    files: Record<string, { name: string; id: string | null }[]>,
    fail?: string,
  ) => {
    vi.stubEnv("SUPABASE_URL", "https://proj.supabase.co/");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    const calls: Call[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const body = init.body instanceof Uint8Array ? "bytes" : String(init.body);
        calls.push({ url, method: init.method!, body });
        if (fail && url.endsWith(fail)) return new Response("boom", { status: 500 });
        if (url.includes("/object/sign/")) {
          return Response.json({ signedURL: "/object/sign/meal-photos/x?token=t" });
        }
        if (url.includes("/object/list/")) {
          const { prefix, limit, offset } = JSON.parse(body) as {
            prefix: string;
            limit: number;
            offset: number;
          };
          return Response.json((files[prefix] ?? []).slice(offset, offset + limit));
        }
        return new Response("{}");
      }),
    );
    return calls;
  };
  const deleted = (calls: Call[]) =>
    calls
      .filter((c) => c.method === "DELETE")
      .flatMap((c) => (JSON.parse(c.body) as { prefixes: string[] }).prefixes);

  it("uploads privately, links with an expiry, and deletes by listing the folders", async () => {
    const calls = fakeStorage({
      [`meals/${USER}/${MEAL}/`]: [
        { name: "photo.jpg", id: "a" },
        { name: "thumb.jpg", id: "b" },
      ],
    });
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    expect(calls.slice(0, 2).map((c) => [c.method, c.url])).toEqual([
      ["POST", `https://proj.supabase.co/storage/v1/object/meal-photos/${at}`],
      [
        "POST",
        `https://proj.supabase.co/storage/v1/object/meal-photos/meals/${USER}/${MEAL}/thumb.jpg`,
      ],
    ]);
    // The other types' photos, in case this meal was saved before in another type.
    expect(deleted(calls)).toEqual([
      `meals/${USER}/${MEAL}/photo.png`,
      `meals/${USER}/${MEAL}/photo.webp`,
    ]);
    calls.length = 0;
    expect(await photos.photoUrl(at, 300)).toBe(
      "https://proj.supabase.co/storage/v1/object/sign/meal-photos/x?token=t",
    );
    expect(JSON.parse(calls[0].body)).toEqual({ expiresIn: 300 });

    calls.length = 0;
    await photos.deleteMealPhotos(USER, MEAL);
    expect(deleted(calls)).toEqual([
      `meals/${USER}/${MEAL}/photo.jpg`,
      `meals/${USER}/${MEAL}/thumb.jpg`,
    ]);
  });

  it("deletes every photo of a person with many meals, page by page", async () => {
    const meals = Array.from(
      { length: 1001 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const files: Record<string, { name: string; id: string | null }[]> = {
      [`meals/${USER}/`]: meals.map((m) => ({ name: m, id: null })),
    };
    for (const m of meals) files[`meals/${USER}/${m}/`] = [{ name: "photo.jpg", id: m }];
    const calls = fakeStorage(files);
    await (await load()).deleteUserPhotos(USER);
    const gone = deleted(calls);
    expect(gone).toHaveLength(1001);
    expect(gone).toContain(`meals/${USER}/${meals[1000]}/photo.jpg`);
    // At most 1000 names per delete call.
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(2);
  });

  it("leaves nothing half-stored when the thumbnail's upload fails", async () => {
    const calls = fakeStorage(
      { [`meals/${USER}/${MEAL}/`]: [{ name: "photo.jpg", id: "a" }] },
      "/thumb.jpg",
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect((await load()).saveMealPhoto(USER, MEAL, jpeg(1), thumb(2))).rejects.toThrow(
      /upload failed: 500/,
    );
    expect(deleted(calls)).toEqual([`meals/${USER}/${MEAL}/photo.jpg`]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("is required in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const photos = await load();
    await expect(photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2))).rejects.toThrow(
      /SUPABASE_URL/,
    );
  });
});
