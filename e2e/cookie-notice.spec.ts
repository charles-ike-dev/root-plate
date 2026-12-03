import path from "path";
import { expect, test } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");

// A first visit: nothing dismissed yet (the config pre-dismisses it for other tests).
test.use({ storageState: { cookies: [], origins: [] } });

const notice = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "Cookies on Rootplate" });

test("the cookie notice shows on a first visit, and never again after OK", async ({ page }) => {
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toContainText("We don't use advertising cookies.");
  // No link to a privacy page that doesn't exist yet (LEGAL_PAGES_READY).
  await expect(notice(page).getByRole("link")).toHaveCount(0);

  await notice(page).getByRole("button", { name: "OK" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toHaveCount(0);
  await page.goto("/analyse/questions");
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("OK can be reached and pressed with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  const ok = notice(page).getByRole("button", { name: "OK" });
  for (let i = 0; i < 40 && !(await ok.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(ok).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveCount(0);
  // Focus carries on from the page, not the top of it.
  await expect(page.locator("#main")).toBeFocused();
});

/** Whether the notice covers any of the start screen's actions. */
async function coversAnAction(page: import("@playwright/test").Page) {
  const card = (await notice(page).boundingBox())!;
  const actions = page.locator("[data-main-action]");
  for (const action of await actions.all()) {
    const box = await action.boundingBox();
    if (!box || !box.width) continue;
    if (
      card.x < box.x + box.width &&
      box.x < card.x + card.width &&
      card.y < box.y + box.height &&
      box.y < card.y + card.height
    ) {
      return true;
    }
  }
  return false;
}

for (const [width, height] of [
  [375, 667],
  [390, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
]) {
  test(`at ${width}x${height} it never covers the start screen's actions`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForSelector("main[data-ready]");
    await expect(notice(page)).toBeVisible();
    expect(await coversAnAction(page)).toBe(false);
  });
}

test("on a page without main actions it floats, where the placement check expects", async ({
  page,
}, testInfo) => {
  await page.goto("/admin/corrections");
  await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();
  await expect(notice(page)).toHaveCSS("position", "fixed");
  // The box besideNoAction() assumes: 16px from the edges on phones, 520px wide at 40px
  // from tablets up. A change to the card's classes must change both.
  const box = (await notice(page).boundingBox())!;
  const viewport = page.viewportSize()!;
  if (testInfo.project.name === "mobile") {
    expect([box.x, box.width]).toEqual([16, viewport.width - 32]);
    expect(viewport.height - (box.y + box.height)).toBe(16);
  } else {
    expect([box.x, box.width]).toEqual([40, 520]);
    expect(viewport.height - (box.y + box.height)).toBe(40);
  }
});

test("where it would cover them it ends the page instead, and floats again on a page without", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toHaveCSS("position", "static");
  await page.goto("/admin/corrections");
  await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();
  await expect(notice(page)).toHaveCSS("position", "fixed");
});

test("it never floats above or below the start screen's actions, whatever the scroll", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toHaveCSS("position", "static");
  await page.mouse.wheel(0, 2000);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(notice(page)).toHaveCSS("position", "static");
});

test("on Confirm, a short phone keeps the Yes and No buttons clear", async ({ page }) => {
  await fakeApi(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await expect(page.getByRole("button", { name: "Yes, analyze it" })).toBeVisible();
  // Checked again a frame after the step's content changes.
  await expect.poll(() => coversAnAction(page)).toBe(false);
});

test("Back and Forward between kept pages re-check where it sits", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the header's page links show on desktop");
  await page.goto("/admin/corrections");
  await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();
  await expect(notice(page)).toHaveCSS("position", "fixed");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Analyse a meal" })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(notice(page)).toHaveCSS("position", "static");
  await page.goBack();
  await expect(notice(page)).toHaveCSS("position", "fixed");
  // The start page comes back from Next's cache, shown again by a style change only.
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
  await expect(notice(page)).toHaveCSS("position", "static");
});
