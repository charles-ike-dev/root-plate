import path from "path";
import { expect, test } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");
const TEXT = /Estimates for general information only/;

test("desktop: the disclaimer is the footer bar, as in Footer/Desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText(TEXT);
  await expect(footer).toContainText("Speak to a doctor or registered dietitian");
  // The bar spans the page; its content sits in the 1200px container (x = 120).
  expect((await footer.boundingBox())!.width).toBe(1440);
  const text = footer.getByText(TEXT);
  expect(Math.round((await text.boundingBox())!.x)).toBe(120 + 16 + 12);
  // Only one disclaimer shows: the one inside the content is for phones.
  await expect(page.getByText(TEXT)).toHaveCount(2);
  await expect(page.getByText(TEXT).and(page.locator(":visible"))).toHaveCount(1);
});

test("phones: the disclaimer sits inside the content and there is no footer bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("contentinfo")).toBeHidden();
  await expect(page.getByRole("main").getByText(TEXT)).toBeVisible();
});

test("every result shows the disclaimer once, on desktop in the footer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeApi(page);
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await expect(page.getByRole("contentinfo").getByText(TEXT)).toBeVisible();
  await expect(page.getByRole("main").getByText(TEXT)).toBeHidden();

  // "About the estimates" scrolls to the footer on desktop.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "About the estimates" })
    .click();
  await expect(page.getByRole("contentinfo")).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeAttached();
});

test("the footer has no links to legal pages that don't exist yet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link")).toHaveCount(0);
});

test("on Corrections, About the estimates scrolls to the footer instead of leaving", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto("/admin/corrections");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "About the estimates" })
    .click();
  await expect(page.getByRole("contentinfo")).toBeInViewport();
  await expect(page).toHaveURL(/\/admin\/corrections$/);
});
