import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The smallest JPEG the metadata stripper follows: SOI, a scan holding n, EOI. */
const tinyJpeg = (n: number) => [0xff, 0xd8, 0xff, 0xda, 0, 2, n, 0xff, 0xd9];
/** The smallest PNG it follows: the signature, an IDAT and an IEND chunk. */
const tinyPng = [
  ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  ...[0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54, 0, 0, 0, 0], // an empty IDAT
  ...[0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0], // IEND
];

const USER = "11111111-1111-4111-8111-111111111111";
const MEAL = "22222222-2222-4222-8222-222222222222";
const jpeg = (n: number) => ({
  bytes: new Uint8Array(tinyJpeg(n)),
  type: "image/jpeg" as const,
});
const thumb = (n: number) => new Uint8Array(tinyJpeg(n));
const VERSION = /^[0-9a-f]{32}$/;

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-photos-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  vi.stubEnv("ADMIN_TOKEN", "photo-tests-admin-key-0123456789abcdef");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
});
afterEach(async () => {
  vi.unstubAllGlobals();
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
const bytesOf = async (res: Response) => [...new Uint8Array(await res.arrayBuffer())];

describe("meal photos on this machine (development)", () => {
  it("stores a photo and its thumbnail, shown only through a signed link", async () => {
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const [, user, meal, version, file] = at.split("/");
    expect([user, meal, file]).toEqual([USER, MEAL, "photo.jpg"]);
    expect(version).toMatch(VERSION);
    const res = await serve(await photos.photoUrl(at));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(await bytesOf(res)).toEqual(tinyJpeg(1));
    expect(photos.thumbPathOf(at)).toBe(`meals/${USER}/${MEAL}/${version}/thumb.jpg`);
    const small = await serve(await photos.photoUrl(photos.thumbPathOf(at)));
    expect(await bytesOf(small)).toEqual(tinyJpeg(2));
  });

  it("refuses a link that's forged, changed or expired, and any path but a meal photo", async () => {
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const url = await photos.photoUrl(at, 60);
    // A character in the middle of the signature (the last one may carry unused bits).
    const i = url.lastIndexOf(".") + 10;
    const changed = `${url.slice(0, i)}${url[i] === "A" ? "B" : "A"}${url.slice(i + 1)}`;
    expect((await serve(changed)).status).toBe(404);
    expect((await serve(`${url}.extra`)).status).toBe(404); // anything added
    const expired = photos.signLocal(at, Date.now() - 1);
    expect((await serve(`/api/photos/${expired}`)).status).toBe(404);
    expect(photos.verifyLocal(photos.signLocal("../../.env.local", Date.now() + 60_000))).toBe(
      null,
    );
    await expect(photos.photoUrl("meals/../../.env.local")).rejects.toThrow();
    // An empty meal id never stands for "all of this person's photos".
    await expect(photos.deleteMealPhotos(USER, "")).rejects.toThrow();
    await expect(photos.saveMealPhoto(USER, "../x", jpeg(1), thumb(2))).rejects.toThrow();
    expect((await serve(await photos.photoUrl(at))).status).toBe(200);
    for (const seconds of [0, -1, 1.5])
      await expect(photos.photoUrl(at, seconds)).rejects.toThrow();
  });

  it("keeps the current photo until a new one is saved, then deletes the old one", async () => {
    const photos = await load();
    const first = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const png = { bytes: new Uint8Array(tinyPng), type: "image/png" as const };
    const second = await photos.saveMealPhoto(USER, MEAL, png, thumb(3));
    expect(second).not.toBe(first);
    expect(second.endsWith("/photo.png")).toBe(true);
    const old = await photos.photoUrl(first);
    expect((await serve(old)).status).toBe(200);
    await photos.deletePhoto(first); // once the meal points to `second`
    expect((await serve(old)).status).toBe(404);
    // A photo that isn't there gets no link, as with Supabase.
    await expect(photos.photoUrl(first)).rejects.toThrow(/404/);
    await expect(photos.photoUrl(photos.thumbPathOf(first))).rejects.toThrow(/404/);
    const small = await serve(await photos.photoUrl(photos.thumbPathOf(second)));
    expect(await bytesOf(small)).toEqual(tinyJpeg(3));
  });

  it("deletes a meal's photos, or everything a person has", async () => {
    const photos = await load();
    const other = "33333333-3333-4333-8333-333333333333";
    const first = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    const second = await photos.saveMealPhoto(USER, other, jpeg(3), thumb(4));
    const [firstUrl, secondUrl] = [await photos.photoUrl(first), await photos.photoUrl(second)];
    await photos.deleteMealPhotos(USER, MEAL);
    expect((await serve(firstUrl)).status).toBe(404);
    expect((await serve(secondUrl)).status).toBe(200);
    await photos.deleteUserPhotos(USER);
    expect((await serve(secondUrl)).status).toBe(404);
  });

  it("stores nothing whose metadata can't be removed", async () => {
    const photos = await load();
    const odd = { bytes: new Uint8Array([0xff, 0xd8, 0x12]), type: "image/jpeg" as const };
    await expect(photos.saveMealPhoto(USER, MEAL, odd, thumb(1))).rejects.toThrow(/stored/);
  });

  it("keeps guest photos off the server (a setting)", async () => {
    expect((await load()).GUEST_PHOTO_RETENTION_HOURS).toBe(0);
  });
});

describe("meal photos in Supabase Storage", () => {
  type Entry = { name: string; id: string | null };
  type Call = { url: string; method: string; body: string };
  const BASE = "https://proj.supabase.co/storage/v1/object";

  /**
   * A fake Storage API over a set of file names: lists one level of a folder by name
   * (sub-folders have no id), deletes by name, and fails uploads ending in `fail`.
   */
  const fakeStorage = (files: Set<string>, fail?: string) => {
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
          const q = JSON.parse(body) as { prefix: string; limit: number; offset: number };
          const level = new Map<string, Entry>();
          for (const f of files) {
            if (!f.startsWith(q.prefix)) continue;
            const [name, ...rest] = f.slice(q.prefix.length).split("/");
            level.set(name, { name, id: rest.length ? null : name });
          }
          const sorted = [...level.values()].sort((a, b) => a.name.localeCompare(b.name));
          return Response.json(sorted.slice(q.offset, q.offset + q.limit));
        }
        if (init.method === "DELETE") {
          for (const p of (JSON.parse(body) as { prefixes: string[] }).prefixes) files.delete(p);
          return Response.json([]);
        }
        files.add(url.slice(`${BASE}/meal-photos/`.length)); // an upload
        return Response.json({});
      }),
    );
    return calls;
  };

  it("uploads privately, links with an expiry, and deletes by listing the folders", async () => {
    const files = new Set<string>();
    const calls = fakeStorage(files);
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["POST", `${BASE}/meal-photos/${at}`],
      ["POST", `${BASE}/meal-photos/${photos.thumbPathOf(at)}`],
    ]);
    expect(calls[0].body).toBe("bytes");

    calls.length = 0;
    expect(await photos.photoUrl(at, 300)).toBe(`${BASE}/sign/meal-photos/x?token=t`);
    expect(JSON.parse(calls[0].body)).toEqual({ expiresIn: 300 });

    await photos.saveMealPhoto(USER, MEAL, jpeg(3), thumb(4)); // a second version
    expect(files.size).toBe(4);
    await photos.deleteMealPhotos(USER, MEAL);
    expect(files.size).toBe(0);
  });

  it("deletes every photo of a person with many meals, page by page", async () => {
    const files = new Set<string>();
    const meals = Array.from(
      { length: 1001 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    for (const m of meals) files.add(`meals/${USER}/${m}/${"a".repeat(32)}/photo.jpg`);
    const other = `meals/${MEAL}/${MEAL}/${"b".repeat(32)}/photo.jpg`; // someone else's
    files.add(other);
    fakeStorage(files);
    await (await load()).deleteUserPhotos(USER);
    expect([...files]).toEqual([other]);
  });

  it("leaves nothing of a failed save behind, and the meal's photo untouched", async () => {
    const files = new Set<string>();
    fakeStorage(files);
    const photos = await load();
    const current = await photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2));
    fakeStorage(files, "/thumb.jpg");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(photos.saveMealPhoto(USER, MEAL, jpeg(3), thumb(4))).rejects.toThrow(
      /upload failed: 500/,
    );
    expect([...files].sort()).toEqual([current, photos.thumbPathOf(current)].sort());
    expect(errors).not.toHaveBeenCalled();
  });

  it("stops, rather than loop, when Storage says it deleted but didn't", async () => {
    const files = new Set([`meals/${USER}/${MEAL}/${"a".repeat(32)}/photo.jpg`]);
    fakeStorage(files);
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      init.method === "DELETE" ? Promise.resolve(Response.json([])) : real(url, init),
    );
    await expect((await load()).deleteMealPhotos(USER, MEAL)).rejects.toThrow(/won't empty/);
  });

  it("is required in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const photos = await load();
    await expect(photos.saveMealPhoto(USER, MEAL, jpeg(1), thumb(2))).rejects.toThrow(
      /SUPABASE_URL/,
    );
  });
});
