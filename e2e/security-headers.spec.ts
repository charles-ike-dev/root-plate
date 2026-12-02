import path from "path";
import { expect, test, type Page } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");

/** Every Content Security Policy violation the page reports, as text. */
async function watchViolations(page: Page) {
  const seen: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Permissions[- ]policy/i.test(m.text())) seen.push(m.text());
  });
  await page.exposeFunction("reportViolation", (v: string) => seen.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { reportViolation: (v: string) => void }).reportViolation(
        `${e.violatedDirective} blocked ${e.blockedURI}`,
      ),
    );
  });
  return seen;
}

test("every page and API answer carries the security headers", async ({ request }) => {
  for (const url of ["/", "/analyse/questions", "/admin/corrections"]) {
    const headers = (await request.get(url)).headers();
    expect(headers["content-security-policy"], url).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"], url).toContain("object-src 'none'");
    expect(headers["content-security-policy"], url).not.toContain("unsafe-eval");
    expect(headers["strict-transport-security"], url).toContain("max-age=63072000");
    expect(headers["x-content-type-options"], url).toBe("nosniff");
    expect(headers["referrer-policy"], url).toBe("strict-origin-when-cross-origin");
    expect(headers["x-frame-options"], url).toBe("DENY");
    expect(headers["permissions-policy"], url).toContain("camera=(self)");
    expect(headers["x-powered-by"], url).toBeUndefined();
  }
  // API answers hold a person's data: never cached.
  const api = await request.get("/api/corrections");
  expect(api.headers()["cache-control"]).toBe("no-store");
  expect(api.headers()["content-security-policy"]).toBeTruthy();
});

test("the photo journey, questions and admin page run with no policy errors", async ({ page }) => {
  const violations = await watchViolations(page);
  await fakeApi(page);

  // Questions first, while no meal is in progress, so they start a new one (with a meal
  // in progress, a new visit shows the start instead).
  await page.goto("/analyse/questions");
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();

  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();

  await page.goto("/admin/corrections");
  await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();

  await page.goto("/dev-components");
  await expect(page.getByRole("main")).toBeVisible();

  expect(violations).toEqual([]);
});
