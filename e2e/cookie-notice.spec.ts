import { expect, test, type Page } from "@playwright/test";

// A first visit: nothing dismissed yet (the config pre-dismisses it for other tests).
test.use({ storageState: { cookies: [], origins: [] } });

const notice = (page: Page) => page.getByRole("region", { name: "Cookies on Rootplate" });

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

test("it comes first for the keyboard, and OK works with Enter", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await page.keyboard.press("Tab");
  const ok = notice(page).getByRole("button", { name: "OK" });
  await expect(ok).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveCount(0);
  // Focus carries on into the page.
  await expect(page.locator("#main")).toBeFocused();
});

test("it is there from the first paint, so nothing jumps down when the page loads", async ({
  page,
}) => {
  // Where the header was when the HTML was first laid out, before React ran.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const header = document.querySelector("header");
      (window as unknown as { firstTop: number }).firstTop =
        header?.getBoundingClientRect().top ?? -1;
    });
  });
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toBeVisible();
  const firstTop = await page.evaluate(() => (window as unknown as { firstTop: number }).firstTop);
  const top = (await page.getByRole("banner").boundingBox())!.y;
  expect(firstTop).toBeGreaterThan(0);
  expect(top).toBe(firstTop);
});

for (const [width, height] of [
  [375, 667],
  [390, 844],
  [1024, 768],
  [1440, 900],
]) {
  test(`at ${width}x${height} it sits above the page, covering nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForSelector("main[data-ready]");
    await expect(notice(page)).toHaveCSS("position", "static");
    // Above the header, so the page and its actions start below it.
    const card = (await notice(page).boundingBox())!;
    const header = (await page.getByRole("banner").boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(header.y);
    // Lined up with the header's content; 520px wide from tablets up, as in Figma.
    expect(card.x).toBe(width < 1024 ? 16 : width < 1280 ? 32 : (width - 1200) / 2);
    if (width >= 640) expect(card.width).toBe(520);
  });
}

test("it is never printed", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await expect(notice(page)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(notice(page)).toBeHidden();
});
