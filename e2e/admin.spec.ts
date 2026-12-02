import { expect, test } from "@playwright/test";
import { E2E_ADMIN_KEY as KEY } from "./fake-api";

test("wrong admin keys after 10 from one address get a 429; the right key always works", async ({
  request,
}, testInfo) => {
  // A fresh address for each run (about 32,000 per project, and the two projects never
  // share one), so earlier runs and repeats against the same server never share a count.
  const octet = (from: number) => from + Math.floor(Math.random() * 127);
  const ip = `198.18.${octet(testInfo.project.name === "mobile" ? 1 : 128)}.${octet(1)}`;
  const get = (key: string) =>
    request.get("/api/corrections", { headers: { "x-admin-token": key, "x-forwarded-for": ip } });

  expect((await get(KEY)).status()).toBe(200);
  for (let i = 0; i < 10; i++) expect((await get(`guess-${i}`)).status()).toBe(401);
  const blocked = await get("guess-11");
  expect(blocked.status()).toBe(429);
  expect((await blocked.json()).error).toMatch(/Too many wrong admin keys/);
  // Nobody can lock the admin out (the address can be faked until ROO-132).
  expect((await get(KEY)).status()).toBe(200);
});

test("the admin routes need the key", async ({ request }) => {
  expect((await request.get("/api/corrections")).status()).toBe(401);
  expect((await request.delete("/api/corrections?id=x")).status()).toBe(401);
});
