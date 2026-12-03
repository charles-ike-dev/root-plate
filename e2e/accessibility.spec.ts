import path from "path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { answerQuestions, fakeApi, pickPhoto } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");

/**
 * Known and waiting for a design decision: in dark mode, white button text on the
 * brand green is 3.7:1 (AA needs 4.5:1 for 15px text). The colours are Figma's Dark
 * values; the design owner is to choose a darker green or dark text (ROO-11). Only
 * that pair is let through, and only in dark mode.
 */
const KNOWN_DARK_BUTTON_CONTRAST = "#ffffff on #22976a";

/**
 * The automated accessibility check (axe, WCAG 2.2 A and AA) on a screen. Serious and
 * critical issues fail the test.
 */
async function check(page: Page, screen: string, scheme: "light" | "dark") {
  // Let entrance animations finish, so colours are measured as people see them.
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const problems = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) =>
      v.nodes
        .filter((n) => {
          if (scheme !== "dark" || v.id !== "color-contrast") return true;
          const data = n.any[0]?.data as { fgColor?: string; bgColor?: string } | undefined;
          // Buttons (and links styled as them) only: other text in that pair still fails.
          const button = /^<(button|a)\b/.test(n.html);
          return !button || `${data?.fgColor} on ${data?.bgColor}` !== KNOWN_DARK_BUTTON_CONTRAST;
        })
        .map((n) => `${screen}: ${v.id} ${n.target.join(" ")}: ${n.failureSummary}`),
    );
  expect.soft(problems, problems.join("\n")).toEqual([]);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme} mode`, () => {
    test.use({ colorScheme: scheme });

    test("the photo journey: start, confirm, result", async ({ page }) => {
      await fakeApi(page);
      await page.goto("/");
      await page.waitForSelector("main[data-ready]");
      await check(page, "start", scheme);
      await pickPhoto(page, MEAL_PHOTO);
      await expect(page.getByRole("button", { name: "Yes, analyze it" })).toBeVisible();
      await check(page, "confirm", scheme);
      await page.getByRole("button", { name: "Yes, analyze it" }).click();
      await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
      await check(page, "result", scheme);
    });

    test("the questions journey: a question, review", async ({ page }) => {
      await fakeApi(page);
      await page.goto("/analyse/questions");
      await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();
      await check(page, "question", scheme);
      await answerQuestions(page);
      await expect(page.getByRole("heading", { name: "Here's what we understood" })).toBeVisible();
      await check(page, "review", scheme);
    });

    test.describe("on a first visit", () => {
      // Nothing dismissed, so the cookie notice shows too.
      test.use({ storageState: { cookies: [], origins: [] } });

      test("the corrections page, the components and the cookie notice", async ({ page }) => {
        await page.goto("/admin/corrections");
        await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Cookies on Rootplate" })).toBeVisible();
        await check(page, "corrections", scheme);
        await page.goto("/dev-components");
        await expect(page.getByRole("main")).toBeVisible();
        await check(page, "components", scheme);
      });
    });
  });
}

// --- the keyboard alone -------------------------------------------------------------

/** Presses Tab until `target` has focus (failing after a page's worth of stops). */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Picks an option with the keyboard: Tab into its group, arrow to it, Space for a box. */
async function choose(page: Page, name: string) {
  const radio = page.getByRole("radio", { name, exact: true });
  const option = radio.or(page.getByRole("checkbox", { name, exact: true }));
  const group = page.getByRole("radiogroup").or(page.getByRole("group")).filter({ has: option });
  for (let i = 0; i < 60; i++) {
    if (await group.evaluate((g) => g.contains(document.activeElement))) break;
    await page.keyboard.press("Tab");
  }
  for (let i = 0; i < 20; i++) {
    if (await option.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("ArrowRight"); // every option in turn (Down moves by row)
  }
  await expect(option).toBeFocused();
  // Arrows select in a radio group, but not the option Tab landed on; Space selects
  // that one, and toggles a checkbox.
  if ((await option.getAttribute("aria-checked")) !== "true") await page.keyboard.press("Space");
  await expect(option).toHaveAttribute("aria-checked", "true");
}

async function next(page: Page) {
  await tabTo(page, page.getByRole("button", { name: /^(Next|Skip|Review answers)$/ }));
  await page.keyboard.press("Enter");
}

test("the questions journey works with the keyboard alone", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  await tabTo(page, page.getByRole("button", { name: /No photo\? Answer a few questions/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByText("Question 1 of")).toBeVisible();

  await choose(page, "Dinner");
  await next(page);
  await tabTo(page, page.getByRole("textbox", { name: "What is the dish called?" }));
  await page.keyboard.type("Harira");
  await next(page);
  for (const answer of ["Beans or lentils", "Bread", "Tomatoes", "Stewed", "Olive oil", "Medium"]) {
    await choose(page, answer);
    await next(page);
  }
  await choose(page, "Tea");
  await next(page);
  await next(page); // the last question is optional

  await expect(page.getByRole("heading", { name: "Here's what we understood" })).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: "Analyze my meal" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();

  await tabTo(page, page.getByRole("button", { name: "Analyze another meal" }));
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: /No photo\? Answer a few questions/ }),
  ).toBeVisible();
});

test("the photo journey works with the keyboard alone", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  // Phones show "Take a photo" first; "Upload a photo" is the file picker on both.
  const upload = page.getByRole("button", { name: "Upload a photo" }).filter({ visible: true });
  await tabTo(page, upload);
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(MEAL_PHOTO);
  await expect(page).toHaveURL(/\/analyse\/confirm$/);

  await tabTo(page, page.getByRole("button", { name: "Yes, analyze it" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Harira" })).toBeVisible();
});

/** The animation length, in seconds, of the start screen's card as it slides in. */
const riseDuration = (page: Page) =>
  page
    .locator("main .animate-rise")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("page animations are turned off", async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector("main[data-ready]");
    expect(await riseDuration(page)).toBeLessThan(0.01);
  });
});

test("page animations run when motion isn't reduced (so the check above means something)", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForSelector("main[data-ready]");
  expect(await riseDuration(page)).toBeGreaterThan(0.1);
});
