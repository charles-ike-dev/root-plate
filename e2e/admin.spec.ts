import { expect, test } from "@playwright/test";

// The browser tests' server has this key (playwright.config.ts).
const KEY = "e2e-admin-key-0123456789-abcdefghijklmn";

test("the admin routes refuse an address after 10 wrong keys in an hour", async ({
  request,
}, testInfo) => {
  // Its own address per project, so this lockout can't affect other tests.
  const ip = `203.0.113.${testInfo.project.name === "mobile" ? 10 : 20}`;
  const get = (key: string) =>
    request.get("/api/corrections", { headers: { "x-admin-token": key, "x-forwarded-for": ip } });

  expect((await get(KEY)).status()).toBe(200);
  for (let i = 0; i < 10; i++) expect((await get(`guess-${i}`)).status()).toBe(401);
  // The 11th try is refused, even with the right key.
  const blocked = await get(KEY);
  expect(blocked.status()).toBe(429);
  expect((await blocked.json()).error).toMatch(/Too many wrong admin keys/);
});

test("the admin routes need the key", async ({ request }) => {
  expect((await request.get("/api/corrections")).status()).toBe(401);
  expect((await request.delete("/api/corrections?id=x")).status()).toBe(401);
});
