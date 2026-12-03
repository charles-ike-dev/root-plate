import { expect, test } from "@playwright/test";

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
});

test("on a short phone it sits at the end of the page, off the photo buttons", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "phones only");
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  const card = await notice(page).boundingBox();
  const action = await page.getByRole("button", { name: "Take a photo" }).boundingBox();
  expect(card && action && card.y > action.y + action.height).toBe(true);
  await expect(notice(page)).toHaveCSS("position", "static");
});

test("where there's room it floats over the page, as in the design", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toHaveCSS("position", "fixed");
  // On the start screen it never covers the main action.
  const card = (await notice(page).boundingBox())!;
  const action = page.getByRole("button", { name: /Take a photo|Upload a photo/ }).filter({
    visible: true,
  });
  const box = (await action.first().boundingBox())!;
  const overlaps =
    card.x < box.x + box.width &&
    box.x < card.x + card.width &&
    card.y < box.y + box.height &&
    box.y < card.y + card.height;
  expect(overlaps).toBe(false);
});
