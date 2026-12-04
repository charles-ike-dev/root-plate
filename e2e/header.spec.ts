import path from "path";
import { expect, test } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");
const START = /No photo\? Answer a few questions/;

test("the header matches Header/Mobile and Header/Desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const header = page.getByRole("banner");
  // Polled: the size only holds once the stylesheet has loaded.
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(56);
  await expect(header.getByRole("navigation")).toBeHidden();
  await expect(header.getByRole("link", { name: "About the estimates" })).toBeVisible();
  await expect(header.getByRole("link", { name: /Corrections/ })).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(72);
  const nav = header.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText([
    "Analyse a meal",
    "How it works",
    "About the estimates",
  ]);
  await expect(nav.getByRole("link", { name: "Analyse a meal" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The wordmark sits at the 1200px container's left edge, as in the frame (x = 120).
  const logo = header.getByRole("link", { name: "Rootplate" });
  expect(Math.round((await logo.boundingBox())!.x)).toBe(120);
});

test("header links show the start's sections, keeping the meal for Back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "How it works" })
    .click();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  await expect(page.getByRole("list", { name: "How it works" })).toBeInViewport();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

test("the info button on phones shows About the estimates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "About the estimates" }).click();
  await expect(page.locator('[data-section="about-the-estimates"]:visible')).toBeInViewport();
});

test("the wordmark starts again from any step", async ({ page }) => {
  // Desktop: on phones the confirm step shows the flow header (its close button).
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page.getByText("We think this is")).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Rootplate" }).click();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await expect(page.getByText("We think this is")).toHaveCount(0);
});

test("Analyse a meal shows the start and keeps the meal; only the wordmark starts again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Analyse a meal" })
    .click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

test("a section link from another page lands on that section", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await page.goto("/admin/corrections");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "How it works" })
    .click();
  await expect(page.getByRole("list", { name: "How it works" })).toBeInViewport();
});

test("leaving and re-entering the flow client-side keeps titles and steps right", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApi(page);
  await page.goto("/admin/corrections");
  await expect(page).toHaveTitle("Corrections · Rootplate");
  // A client-side navigation into the flow.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Analyse a meal" })
    .click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page.getByText("We think this is")).toBeVisible();
  await expect(page).toHaveTitle("Confirm your meal · Rootplate");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await expect(page).toHaveTitle("Corrections · Rootplate");
  await page.goForward();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await page.goForward();
  await expect(page.getByText("We think this is")).toBeVisible();

  // Back to Corrections again (the flow kept in memory), then Back to analysis.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveTitle("Corrections · Rootplate");
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page.getByText("We think this is")).toBeVisible();
});

test("the info button on a result scrolls to its disclaimer and stays on the result", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "About the estimates" }).click();
  await expect(page.locator('[data-section="about-the-estimates"]:visible')).toBeInViewport();
  await expect(page).toHaveURL(/\/analyse\/result$/);
});
