import { expect, test } from "@playwright/test";

// Sign-in's server side (ROO-65) in the production build: Better Auth's routes answer,
// the session cookie is HttpOnly, Secure and SameSite, and a wrong password is refused.
// The pages come with their tickets (sign-up 33, sign-in 34).

const PASSWORD = "correct horse battery";

test("signs up, reads the session and refuses a wrong password", async ({
  request,
  baseURL,
}, testInfo) => {
  // Each project (mobile, desktop) its own person, as they share one server.
  const email = `ada-${testInfo.project.name}@example.com`;
  const headers = { origin: baseURL!, "content-type": "application/json" };

  const up = await request.post("/api/auth/sign-up/email", {
    headers,
    data: { name: "Ada", email, password: PASSWORD },
  });
  expect(up.status()).toBe(200);
  const set = up
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value)
    .find((v) => v.includes("session_token"));
  expect(set).toMatch(/^__Secure-rootplate\.session_token=/);
  expect(set).toMatch(/; HttpOnly/i);
  expect(set).toMatch(/; Secure/i);
  expect(set).toMatch(/; SameSite=Lax/i);

  const cookie = set!.split(";")[0];
  const session = await request.get("/api/auth/get-session", { headers: { cookie } });
  expect(session.status()).toBe(200);
  const body = await session.json();
  expect(body.user).toMatchObject({ email, name: "Ada" });
  // The token stays in the HttpOnly cookie.
  expect(body.session).not.toHaveProperty("token");
  expect(session.headers()["cache-control"]).toContain("no-store");

  const wrong = await request.post("/api/auth/sign-in/email", {
    headers,
    data: { email, password: "not the password" },
  });
  expect(wrong.status()).toBe(401);
});
