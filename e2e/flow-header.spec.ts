import path from "path";
import { expect, test } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");
const START = /No photo\? Answer a few questions/;

test.use({ viewport: { width: 390, height: 844 } });

test("phones show Header/Mobile Flow on confirm, with the step's title", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  const header = page.getByRole("banner");
  await expect(header.getByRole("heading", { name: "Confirm your meal" })).toBeVisible();
  await expect.poll(async () => (await header.boundingBox())?.height).toBe(56);
  await expect(header.getByRole("button", { name: "Back" })).toBeVisible();
  // Back goes to the previous step.
  await header.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
});

test("on the questions, Back goes to the previous question, then out, keeping answers", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: START }).click();
  const header = page.getByRole("banner");
  const title = header.getByRole("heading");
  await expect(title).toHaveText("Question 1 of 10");
  await page.getByRole("radio", { name: "Dinner", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(title).toHaveText("Question 2 of 10");

  // Back: the previous question, its answer kept.
  await header.getByRole("button", { name: "Back" }).click();
  await expect(title).toHaveText("Question 1 of 10");
  await expect(page.getByRole("radio", { name: "Dinner", exact: true })).toBeChecked();
  // Back again: out of the questions; a double tap never leaves the app.
  await header.getByRole("button", { name: "Back" }).dblclick();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  // The answers are still there: Back in the browser returns to them.
  await page.goBack();
  await expect(page.getByRole("radio", { name: "Dinner", exact: true })).toBeChecked();
});

test("Back works on a step opened directly, with no history to go back to", async ({ page }) => {
  await page.goto("/analyse/questions");
  await page.getByRole("radio", { name: "Dinner", exact: true }).click();
  await page.getByRole("banner").getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});

test("the close button leaves the flow and starts again", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("banner").getByRole("button", { name: "Close and start again" }).click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await page.goForward();
  await expect(page.getByText("We think this is")).toHaveCount(0);
});

test("results and desktop keep the standard header", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Rootplate" })).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goBack();
  await expect(page.getByText("We think this is")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: "Back" })).toHaveCount(0);
});

test("a double tap on Close starts again and nothing else", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("banner").getByRole("button", { name: "Close and start again" }).dblclick();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  // The second tap didn't follow the guest header's info link (which would scroll down).
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("the header's buttons work straight after the page loads", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/analyse/questions");
  await expect(page.locator("main[data-ready]")).toBeAttached();
  // No waiting: the double-tap guard must not swallow a first tap.
  await page.getByRole("banner").getByRole("button", { name: "Close and start again" }).click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
});
