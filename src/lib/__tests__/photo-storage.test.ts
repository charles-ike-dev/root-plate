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
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), jpeg(2));
    expect(at).toBe(`meals/${USER}/${MEAL}/photo.jpg`);
    const res = await serve(await photos.photoUrl(at));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0xff, 0xd8, 1]);
    const thumb = await serve(await photos.photoUrl(photos.thumbPathOf(at)));
    expect([...new Uint8Array(await thumb.arrayBuffer())]).toEqual([0xff, 0xd8, 2]);
  });

  it("refuses a link that's forged, changed or expired, and any path but a meal photo", async () => {
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), jpeg(2));
    const url = await photos.photoUrl(at, 60);
    expect((await serve(`${url.slice(0, -2)}xx`)).status).toBe(404); // a changed signature
    const other = photos.signLocal(`meals/${USER}/${MEAL}/photo.jpg`, Date.now() - 1);
    expect((await serve(`/api/photos/${other}`)).status).toBe(404); // expired
    expect(
      photos.verifyLocal(photos.signLocal("../../.env.local", Date.now() + 60_000)),
    ).toBeNull();
    expect(() => photos.photoPath("../x", MEAL, "photo", "image/jpeg")).toThrow();
  });

  it("deletes a meal's photos, or everything a person has", async () => {
    const photos = await load();
    const other = "33333333-3333-4333-8333-333333333333";
    const first = await photos.saveMealPhoto(USER, MEAL, jpeg(1), jpeg(2));
    const second = await photos.saveMealPhoto(USER, other, jpeg(3), jpeg(4));
    await photos.deleteMealPhotos(USER, MEAL);
    expect((await serve(await photos.photoUrl(first))).status).toBe(404);
    expect((await serve(await photos.photoUrl(second))).status).toBe(200);
    await photos.deleteUserPhotos(USER);
    expect((await serve(await photos.photoUrl(second))).status).toBe(404);
  });

  it("keeps guest photos off the server (a setting)", async () => {
    expect((await load()).GUEST_PHOTO_RETENTION_HOURS).toBe(0);
  });
});

describe("meal photos in Supabase Storage", () => {
  it("uploads privately, links with an expiry, and deletes by listing the folders", async () => {
    vi.stubEnv("SUPABASE_URL", "https://proj.supabase.co/");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    const calls: { url: string; method: string; body: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({
          url,
          method: init.method!,
          body: String(init.body instanceof Uint8Array ? "bytes" : init.body),
        });
        if (url.includes("/object/sign/")) {
          return Response.json({ signedURL: "/object/sign/meal-photos/x?token=t" });
        }
        if (url.includes("/object/list/")) {
          const { prefix } = JSON.parse(String(init.body)) as { prefix: string };
          return Response.json(
            prefix.endsWith(`${MEAL}/`)
              ? [
                  { name: "photo.jpg", id: "a" },
                  { name: "thumb.jpg", id: "b" },
                ]
              : [],
          );
        }
        return new Response("{}");
      }),
    );
    const photos = await load();
    const at = await photos.saveMealPhoto(USER, MEAL, jpeg(1), jpeg(2));
    expect(calls[0]).toMatchObject({
      url: `https://proj.supabase.co/storage/v1/object/meal-photos/${at}`,
      method: "POST",
    });
    expect(await photos.photoUrl(at, 300)).toBe(
      "https://proj.supabase.co/storage/v1/object/sign/meal-photos/x?token=t",
    );
    expect(JSON.parse(calls[2].body)).toEqual({ expiresIn: 300 });

    await photos.deleteMealPhotos(USER, MEAL);
    const del = calls.at(-1)!;
    expect(del.method).toBe("DELETE");
    expect(JSON.parse(del.body)).toEqual({
      prefixes: [`meals/${USER}/${MEAL}/photo.jpg`, `meals/${USER}/${MEAL}/thumb.jpg`],
    });
  });

  it("is required in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const photos = await load();
    await expect(photos.saveMealPhoto(USER, MEAL, jpeg(1), jpeg(2))).rejects.toThrow(
      /SUPABASE_URL/,
    );
  });
});
