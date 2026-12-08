import path from "path";
import { expect, test, type Page } from "@playwright/test";
import { fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");
const START = /No photo\? Answer a few questions/;

async function toResult(page: Page) {
  await page.goto("/");
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await page.getByRole("button", { name: "Yes, analyse it" }).click();
  await expect(page).toHaveURL(/\/analyse\/result$/);
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
}

test("each step has its own URL, and Back goes through them", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await page.getByRole("button", { name: "No, it's something else" }).click();
  await expect(page).toHaveURL(/\/analyse\/questions$/);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  await expect(page.getByRole("button", { name: START })).toBeVisible();
});

test("a step's URL opened directly shows that step, if there's a meal for it", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  // A new visit to the result's URL in the same tab (not a reload) still shows it.
  await page.goto("/analyse/result");
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await page.goto("/analyse/confirm");
  await expect(page.getByText("We think this is")).toBeVisible();
});

test("a step's URL with nothing to show goes to the start, and its URL follows", async ({
  page,
}) => {
  await fakeApi(page);
  for (const url of ["/analyse/result", "/analyse/review", "/analyse/confirm"]) {
    await page.goto(url);
    await expect(page.getByRole("button", { name: START })).toBeVisible();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  }
  // The questions can always be opened directly.
  await page.goto("/analyse/questions");
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();
});

test("a link to / from another page shows the start, with the meal kept for Back", async ({
  page,
}) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/admin/corrections");
  await page.getByRole("banner").getByRole("link").first().click();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  await expect(page.getByRole("button", { name: START })).toBeVisible();
});

test("questions opened directly survive a refresh", async ({ page }) => {
  await page.goto("/analyse/questions");
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/analyse\/questions$/);
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();
});

test("each step has its own tab title", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await expect(page).toHaveTitle("Your results · Rootplate");
  await page.reload();
  await expect(page).toHaveTitle("Your results · Rootplate");
  await page.goBack();
  await expect(page).toHaveTitle("Confirm your meal · Rootplate");
  await page.goBack();
  await expect(page).toHaveTitle("Rootplate · Good health starts from your plate");
});

test("old and bare URLs redirect", async ({ page }) => {
  await page.goto("/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.goto("/analyse");
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});

test("no page scrolls sideways at phone, tablet or desktop width", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of [
      "/",
      "/analyse/questions",
      "/analyse/result",
      "/admin/corrections",
      "/welcome",
    ]) {
      await page.goto(url);
      await expect(page.getByRole("main")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${url} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test("the flow column matches the frames: 16px gutter on phones, 560px from tablets", async ({
  page,
}) => {
  await fakeApi(page);
  for (const [width, expected] of [
    [390, 358],
    [768, 560],
    [1440, 560],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    // The column is main's content box (inside its gutter).
    const box = await page.getByRole("main").evaluate((el) => {
      const style = getComputedStyle(el);
      const left = parseFloat(style.paddingLeft);
      const rect = el.getBoundingClientRect();
      return { x: rect.left + left, width: el.clientWidth - left - parseFloat(style.paddingRight) };
    });
    expect(Math.round(box.width), `column at ${width}px`).toBe(expected);
    expect(Math.round(box.x), `column centred at ${width}px`).toBe((width - expected) / 2);
  }
});

test("a query string on arrival is kept; a section hash is dropped once scrolled to", async ({
  page,
}) => {
  await page.goto("/?utm_source=newsletter#how-it-works");
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  // A hash that isn't a section of the page stays (another query string, so the
  // browser loads the page rather than only jumping to a fragment).
  await page.goto("/?ref=other#top");
  await expect(page.getByRole("main")).toHaveAttribute("data-ready", "true");
  await expect(page).toHaveURL(/\?ref=other#top$/);
  await page.goto("/?utm_source=newsletter#how-it-works");
  await expect(page).toHaveURL(/\/\?utm_source=newsletter$/);
  // A hash that isn't valid percent-encoding doesn't break the flow.
  await page.goto("/#50%off");
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await page.getByRole("button", { name: START }).click();
  await expect(page).toHaveURL(/\/analyse\/questions$/);
});

test("Corrections has its own title after the flow (a new page load)", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/admin/corrections");
  await expect(page).toHaveTitle("Corrections · Rootplate");
});

test("a step's URL doesn't send the start screen before the saved flow loads", async ({ page }) => {
  const html = await (await page.request.get("/analyse/result")).text();
  expect(html).not.toContain("Answer a few questions");
  expect(html).toContain('aria-busy="true"');
  // The start page itself is rendered on the server as before.
  expect(await (await page.request.get("/")).text()).toContain("Answer a few questions");
});

test("Back across documents shows the step's title, not the first page's", async ({ page }) => {
  await fakeApi(page);
  // The first page loaded is / (its own title is the site's); the result came by pushState.
  await toResult(page);
  await page.goto("/admin/corrections");
  await expect(page).toHaveTitle("Corrections · Rootplate");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await expect(page).toHaveTitle("Your results · Rootplate");
});

test("Back to the page first loaded changes the step without reloading", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  // A reload would have cleared the marker.
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
});

test("the questions URL opened later keeps the meal in progress and shows the start", async ({
  page,
}) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/analyse/questions");
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  await expect(page.getByText("Sorry we got that wrong")).toHaveCount(0);
  // The meal is still there: its result opens again.
  await page.goto("/analyse/result");
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

test("Back to analysis on Corrections returns to the meal's step", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/admin/corrections");
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page).toHaveURL(/\/analyse\/result$/);
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

test("after a refresh, Back shows the previous step's title", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("We think this is")).toBeVisible();
  await expect(page).toHaveTitle("Confirm your meal · Rootplate");
});

test("a link from Corrections into the flow never paints a saved meal's step", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/admin/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  // Check every frame from the click on: the old result must never be visible.
  await page.evaluate(() => {
    const w = window as unknown as { sawResult: boolean };
    w.sawResult = false;
    const check = () => {
      for (const h of document.querySelectorAll("h2")) {
        if (h.textContent === "Harira" && h.checkVisibility()) w.sawResult = true;
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
  await page.getByRole("banner").getByRole("link").first().click();
  await expect(page.getByRole("button", { name: START })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sawResult: boolean }).sawResult)).toBe(
    false,
  );
});

test("Back to analysis works after Corrections was refreshed, and Ctrl-click keeps the page", async ({
  page,
}) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/admin/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.reload();
  const back = page.getByRole("link", { name: "Back to analysis" });
  // A modified click is the browser's (a new tab), not a navigation here.
  const popup = page.context().waitForEvent("page");
  await back.click({ modifiers: ["ControlOrMeta"] });
  await (await popup).close();
  await expect(page).toHaveURL(/\/admin\/corrections$/);

  await back.click();
  await expect(page).toHaveURL(/\/analyse\/result$/);
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

test("Back to analysis after a refresh of Corrections returns to questions in progress", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: START }).click();
  await page.getByRole("radio", { name: "Dinner", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("main").getByText("Question 2 of")).toBeVisible();
  await page.goto("/admin/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.reload();
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page).toHaveURL(/\/analyse\/questions$/);
  await expect(page.getByRole("main").getByText("Question 2 of")).toBeVisible();
});

test("Back to analysis from Corrections opened first returns to the meal, not out of the app", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/admin/corrections");
  await page.getByRole("banner").getByRole("link").first().click();
  await pickPhoto(page, MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page).toHaveURL(/\/analyse\/confirm$/);
  await expect(page.getByText("We think this is")).toBeVisible();
});

test("Back to analysis resumes questions in progress after / was opened in between", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: START }).click();
  await page.getByRole("radio", { name: "Dinner", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.goto("/");
  await page.goto("/admin/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.reload();
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page).toHaveURL(/\/analyse\/questions$/);
  await expect(page.getByRole("main").getByText("Question 2 of")).toBeVisible();
});

test("Back to analysis resumes the meal even after / was opened in between", async ({ page }) => {
  await fakeApi(page);
  await toResult(page);
  await page.goto("/");
  await page.goto("/admin/corrections");
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  await page.reload();
  await page.getByRole("link", { name: "Back to analysis" }).click();
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});
