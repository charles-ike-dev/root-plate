import path from "path";
import { expect, test, type Page } from "@playwright/test";
import { analysisFor, fakeApi } from "./fake-api";

const MEAL_PHOTO = path.join(__dirname, "fixtures", "meal.png");

async function uploadPhoto(page: Page) {
  // The visible buttons open hidden file inputs; the first one is the plain upload.
  await page.locator('input[type="file"]:not([capture])').setInputFiles(MEAL_PHOTO);
}

/** Answers every question with the given choices or text, then opens Review. */
async function answerQuestions(page: Page) {
  // Single-choice questions are radio groups, multiple-choice ones checkbox groups.
  const choose = (name: string) =>
    page
      .getByRole("radio", { name, exact: true })
      .or(page.getByRole("checkbox", { name, exact: true }))
      .click();
  const next = () => page.getByRole("button", { name: /^(Next|Skip|Review answers)$/ }).click();

  await choose("Dinner");
  await next();
  await page.getByRole("textbox", { name: "What is the dish called?" }).fill("Harira");
  await next();
  await choose("Beans or lentils");
  await next();
  await choose("Bread");
  await next();
  await choose("Tomatoes");
  await next();
  await choose("Stewed");
  await next();
  await choose("Olive oil");
  await next();
  await choose("Medium");
  await next();
  await choose("Tea");
  await next();
  await next(); // the last question ("Anything else?") is optional
}

/** How many photos the app keeps in the browser (IndexedDB). */
const storedPhotos = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("rootplate", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("photos");
        open.onsuccess = () => {
          const count = open.result.transaction("photos").objectStore("photos").count();
          count.onsuccess = () => {
            resolve(count.result);
            open.result.close();
          };
        };
      }),
  );

async function expectResult(page: Page, foodName: string) {
  await expect(page.getByRole("heading", { name: foodName })).toBeVisible();
  await expect(page.getByLabel(/Health score 8 out of 10/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Analyze another meal" })).toBeVisible();
}

test("photo journey: upload, confirm, results", async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto("/");

  await uploadPhoto(page);
  await expect(page.getByText("We think this is")).toBeVisible();
  await expect(page.getByText("Harira", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Harira");

  expect(calls.describe).toHaveLength(1);
  expect(calls.analyze).toHaveLength(1);
  // The confirmed description and the photo are both sent for analysis.
  const sent = calls.analyze[0].postData() ?? "";
  expect(sent).toContain("A bowl of tomato and lentil soup");
  expect(sent).toContain('name="image"');
});

test("a refresh keeps the result and the photo, and the photo is sent again", async ({ page }) => {
  const calls = await fakeApi(page, {
    analyze: [
      { json: { analysis: analysisFor(["Tomato soup"]) } },
      { json: { analysis: analysisFor(["Harira"]) } },
    ],
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Tomato soup");

  await page.reload();
  await expectResult(page, "Tomato soup");
  await expect(page.getByRole("img", { name: "Your meal" })).toBeVisible();

  // A re-analysis after the refresh still has the photo.
  await page.getByRole("button", { name: "Wrong name?" }).click();
  await page.getByRole("textbox", { name: "Correct name for Tomato soup" }).fill("Harira");
  await page.getByRole("button", { name: "Save and re-analyze" }).click();
  await expectResult(page, "Harira");
  expect(calls.analyze[1].postData()).toContain('name="image"');
});

test("Back and Forward move between steps, and a refresh keeps answers", async ({ page }) => {
  // Two full sets of answers and several reloads: slow on a busy CI runner.
  test.slow();
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /No photo\? Answer a few questions/ }).click();
  await page.getByRole("radio", { name: "Dinner", exact: true }).click();
  await page.getByRole("button", { name: "Next" }).click();

  // A refresh in the questions keeps the answer and the question on screen.
  await page.reload();
  await expect(page.getByText("Question 2 of")).toBeVisible();
  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(page.getByRole("radio", { name: "Dinner", exact: true })).toBeChecked();
  await answerQuestions(page);
  const review = page.getByRole("heading", { name: "Here's what we understood" });
  await expect(review).toBeVisible();

  await page.reload();
  await expect(review).toBeVisible();
  await expect(page.getByText("Harira", { exact: false }).first()).toBeVisible();

  await page.goBack();
  await expect(page.getByText(`Question 10 of`)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await page.goForward();
  await page.goForward();
  await expect(review).toBeVisible();

  await page.getByRole("button", { name: "Analyze my meal" }).click();
  await expectResult(page, "Harira");
  await page.goBack();
  await expect(review).toBeVisible();
});

test("coming back from another page shows the step of the entry landed on", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /No photo\? Answer a few questions/ }).click();
  await answerQuestions(page);
  await page.getByRole("button", { name: "Analyze my meal" }).click();
  await expectResult(page, "Harira");

  await page.getByRole("link", { name: "Corrections" }).click();
  await expect(page).toHaveURL(/\/admin\/corrections$/);
  // Two entries back from Corrections is the Review step, not the result.
  await page.evaluate(() => history.go(-2));
  await expect(page.getByRole("heading", { name: "Here's what we understood" })).toBeVisible();
  await page.goForward();
  await expectResult(page, "Harira");
});

test("an answer changed and then reached with Back is the one analysed", async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /No photo\? Answer a few questions/ }).click();
  await answerQuestions(page);
  await page.getByRole("button", { name: /^Dish name/ }).click();
  await page.getByRole("textbox", { name: "What is the dish called?" }).fill("Lentil soup");

  // Back to Review without pressing "Review answers".
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Here's what we understood" })).toBeVisible();
  await expect(page.getByText("Lentil soup", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Analyze my meal" }).click();
  await expectResult(page, "Harira");
  expect(calls.analyze[0].postData()).toContain("Dish name: lentil soup.");
});

test("Back from the confirm screen cancels the analysis in progress", async ({ page }) => {
  await fakeApi(page);
  // Hold the analysis so it is still running when Back is pressed.
  let release = () => {};
  let answered: Promise<void> = new Promise(() => {});
  await page.route("**/api/analyze", async (route) => {
    let done = () => {};
    answered = new Promise((r) => (done = r));
    await new Promise<void>((r) => (release = r));
    // The browser has cancelled this request, so answering it may fail.
    await route.fulfill({ json: { analysis: analysisFor() } }).catch(() => {});
    done();
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expect(page.getByText("Analyzing your meal…")).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  release();
  // The cancelled analysis doesn't jump to the result or show an error.
  await answered;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  await expect(page.getByRole("heading", { name: "Harira" })).toHaveCount(0);
  // (Error banners are in main; Next's route announcer reads out the new tab title.)
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("a photo lost on refresh sends the person back to add it again", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await uploadPhoto(page);
  await expect(page.getByText("We think this is")).toBeVisible();

  // As if the browser dropped the stored photo (private mode, storage cleared).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase("rootplate");
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      }),
  );
  await page.reload();
  await expect(
    page.getByRole("alert").filter({ hasText: "couldn't keep your photo" }),
  ).toContainText("Please add it again");
  await expect(page.getByText("We think this is")).toHaveCount(0);
  // Back and Forward can't reach a confirm screen without its photo either.
  await page.goForward();
  await expect(page.getByText("We think this is")).toHaveCount(0);
});

test("an error belongs to its step: Back clears it", async ({ page }) => {
  await fakeApi(page, {
    analyze: [{ status: 429, json: { error: "Too many analyses right now." } }],
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  const banner = page.getByRole("alert").filter({ hasText: "Too many analyses" });
  await expect(banner).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test("the logo starts again, even while an analysis is running", async ({ page }) => {
  await fakeApi(page);
  let release = () => {};
  let answered: Promise<void> = new Promise(() => {});
  await page.route("**/api/analyze", async (route) => {
    let done = () => {};
    answered = new Promise((r) => (done = r));
    await new Promise<void>((r) => (release = r));
    // The browser has cancelled this request, so answering it may fail.
    await route.fulfill({ json: { analysis: analysisFor() } }).catch(() => {});
    done();
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expect(page.getByText("Analyzing your meal…")).toBeVisible();

  await page.getByRole("banner").getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  release();
  await answered;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  await expect(page.getByRole("heading", { name: "Harira" })).toHaveCount(0);
  // Back from the fresh start leaves the app, as after "Analyze another meal".
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("a double click on the logo starts again once, without leaving the app", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Harira");

  await page.getByRole("banner").getByRole("button").first().dblclick();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});

test("after a refresh, starting again still deletes the meal's photo", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Harira");
  await page.reload();
  await expectResult(page, "Harira");

  // Going back to the first entry now loads the earlier page, which can cut the
  // deletion off; the app finishes it when it starts again.
  await page.getByRole("button", { name: "Analyze another meal" }).click();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await expect.poll(() => storedPhotos(page)).toBe(0);
});

test("Analyze another meal starts again, and then Back leaves the app", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Harira");
  expect(await storedPhotos(page)).toBe(1);

  await page.getByRole("button", { name: "Analyze another meal" }).click();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  // The meal's photo is deleted from the browser once nothing uses it.
  await expect.poll(() => storedPhotos(page)).toBe(0);
  // Forward to the old meal's entries shows the start, not a step of the old meal.
  await page.goForward();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await expect(page.getByText("We think this is")).toHaveCount(0);
  await page.goBack();
  await page.reload();
  await expect(page.getByRole("button", { name: /No photo\? Answer/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Harira" })).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("questions journey: no photo, answer, review, results", async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto("/");

  await page.getByRole("button", { name: /No photo\? Answer a few questions/ }).click();
  await answerQuestions(page);

  await expect(page.getByRole("heading", { name: "Here's what we understood" })).toBeVisible();
  await expect(page.getByText("harira", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Analyze my meal" }).click();

  await expectResult(page, "Harira");
  expect(calls.describe).toHaveLength(0);
  expect(calls.analyze).toHaveLength(1);
  const sent = calls.analyze[0].postData() ?? "";
  expect(sent).toContain("Dish name: harira.");
  expect(sent).not.toContain('name="image"');
});

test("fix a food name on the results and see the new analysis", async ({ page }) => {
  const calls = await fakeApi(page, {
    analyze: [
      { json: { analysis: analysisFor(["Tomato soup"]) } },
      { json: { analysis: analysisFor(["Harira"]) } },
    ],
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Tomato soup");

  await page.getByRole("button", { name: "Wrong name?" }).click();
  await page.getByRole("textbox", { name: "Correct name for Tomato soup" }).fill("Harira");
  await page.getByRole("button", { name: "Save and re-analyze" }).click();

  // Typing already changes the heading, so wait for the re-analysis itself: the second
  // analyze call, and the new result replacing the edit form.
  await expect.poll(() => calls.analyze.length).toBe(2);
  await expect(page.getByRole("button", { name: "Save and re-analyze" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: /Correct name for/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Wrong name?" })).toBeVisible();
  await expectResult(page, "Harira");
  await expect(page.getByRole("heading", { name: "Tomato soup" })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /review/ })).toContainText(
    "Your corrected names were sent for review",
  );
  expect(calls.corrections).toHaveLength(1);
  expect(calls.corrections[0].postDataJSON()).toMatchObject({
    fixes: [{ original: "Tomato soup", corrected: "Harira" }],
  });
  expect(calls.analyze[1].postData()).toContain('"corrected":"Harira"');
});

// ROO-50 (26) adds a dedicated "Try again" screen; until then the error shows as a
// banner and the person tries again with the same button.
test("error journey: the analysis fails, then trying again works", async ({ page }) => {
  const calls = await fakeApi(page, {
    analyze: [
      { status: 502, json: { error: "The AI service had a problem. Please try again." } },
      { json: { analysis: analysisFor() } },
    ],
  });
  await page.goto("/");
  await uploadPhoto(page);

  // Next.js also renders an empty role="alert" route announcer, so match by text.
  const errorBanner = page.getByRole("alert").filter({ hasText: "The AI service had a problem" });
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expect(errorBanner).toBeVisible();

  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Harira");
  await expect(errorBanner).toHaveCount(0);
  expect(calls.analyze).toHaveLength(2);
});

test("a correction the server can't take is never confirmed", async ({ page }) => {
  const calls = await fakeApi(page, {
    analyze: [
      { json: { analysis: analysisFor(["Tomato soup"]) } },
      { json: { analysis: analysisFor(["Harira"]) } },
    ],
    corrections: [
      {
        status: 503,
        json: {
          error: "We can't take more corrections right now, so yours wasn't saved.",
          saved: 0,
        },
      },
    ],
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Tomato soup");

  await page.getByRole("button", { name: "Wrong name?" }).click();
  await page.getByRole("textbox", { name: "Correct name for Tomato soup" }).fill("Harira");
  await page.getByRole("button", { name: "Save and re-analyze" }).click();

  await expect.poll(() => calls.analyze.length).toBe(2);
  await expect(page.getByRole("status").filter({ hasText: /review/ })).toContainText(
    "couldn't send them for review",
  );
  await expect(page.getByText(/sent for review, so the app can learn/)).toHaveCount(0);
  await expectResult(page, "Harira");
});

test("an unreadable 6 MB GIF is refused in the browser with the reason, and nothing is uploaded", async ({
  page,
}) => {
  const calls = await fakeApi(page);
  await page.goto("/");
  await page.locator('input[type="file"]:not([capture])').setInputFiles({
    name: "meal.gif",
    mimeType: "image/gif",
    buffer: Buffer.alloc(6 * 1024 * 1024),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "That photo can't be used" }),
  ).toContainText("isn't a JPEG, PNG or WebP file");
  expect(calls.describe).toHaveLength(0);
});

test("a readable GIF is converted to JPEG in the browser and uploaded", async ({ page }) => {
  const calls = await fakeApi(page);
  await page.goto("/");
  await page.locator('input[type="file"]:not([capture])').setInputFiles({
    name: "meal.gif",
    mimeType: "image/gif",
    // A real 1 × 1 GIF.
    buffer: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"),
  });
  await expect(page.getByText("We think this is")).toBeVisible();
  expect(calls.describe).toHaveLength(1);
  const sent = calls.describe[0].postData() ?? "";
  expect(sent).toContain('filename="meal.jpg"');
  expect(sent).toContain("Content-Type: image/jpeg");
});

test("a partial save says only some names were sent", async ({ page }) => {
  await fakeApi(page, {
    analyze: [
      { json: { analysis: analysisFor(["Tomato soup", "Bread"]) } },
      { json: { analysis: analysisFor(["Harira", "Msemen"]) } },
    ],
    corrections: [{ json: { saved: 1, refused: 1, results: ["saved", "refused"] } }],
  });
  await page.goto("/");
  await uploadPhoto(page);
  await page.getByRole("button", { name: "Yes, analyze it" }).click();
  await expectResult(page, "Tomato soup");

  await page.getByRole("button", { name: "Wrong name?" }).first().click();
  await page.getByRole("textbox", { name: "Correct name for Tomato soup" }).fill("Harira");
  await page.getByRole("button", { name: "Wrong name?" }).click();
  await page.getByRole("textbox", { name: "Correct name for Bread" }).fill("Msemen");
  await page.getByRole("button", { name: "Save and re-analyze" }).click();

  await expect(page.getByRole("status").filter({ hasText: /review/ })).toContainText(
    "Some were sent for review",
  );
  await expectResult(page, "Harira");
});

test("the file picker offers any image, so other formats can be converted", async ({ page }) => {
  await page.goto("/");
  for (const input of await page.locator('input[type="file"]').all()) {
    await expect(input).toHaveAttribute("accept", "image/*");
  }
});

test("options are radio and checkbox groups that work with the keyboard", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /No photo\? Answer a few questions/ }).click();

  // Question 1 is single choice: a radio group with one tab stop; arrows move and select.
  const meal = page.getByRole("radiogroup", { name: "What kind of meal is this?" });
  await expect(meal.getByRole("radio")).toHaveCount(6);
  await meal.getByRole("radio", { name: "Breakfast" }).click();
  await expect(meal.getByRole("radio", { name: "Breakfast" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("ArrowRight");
  await expect(meal.getByRole("radio", { name: "Lunch" })).toBeFocused();
  await expect(meal.getByRole("radio", { name: "Lunch" })).toHaveAttribute("aria-checked", "true");
  await expect(meal.getByRole("radio", { name: "Breakfast" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(meal.getByRole("radio", { name: "Lunch" })).toHaveAttribute("tabindex", "0");
  await expect(meal.getByRole("radio", { name: "Dinner" })).toHaveAttribute("tabindex", "-1");
  // Space on the selected radio keeps it selected (a radio can't be unchecked).
  await page.keyboard.press("Space");
  await expect(meal.getByRole("radio", { name: "Lunch" })).toHaveAttribute("aria-checked", "true");
  // ArrowDown goes to the option directly below in the grid, not the next in the row.
  const lunch = (await meal.getByRole("radio", { name: "Lunch" }).boundingBox())!;
  await page.keyboard.press("ArrowDown");
  const below = (await meal.locator(":focus").boundingBox())!;
  expect(Math.round(below.x)).toBe(Math.round(lunch.x));
  expect(below.y).toBeGreaterThan(lunch.y);
  await expect(meal.locator(":focus")).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip" }).click();

  // Question 3 is multiple choice: a checkbox group; arrows move focus, Space toggles.
  const protein = page.getByRole("group", { name: "Which proteins are in it?" });
  await protein.getByRole("checkbox", { name: "Chicken" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(protein.getByRole("checkbox", { name: "Beef" })).toBeFocused();
  await expect(protein.getByRole("checkbox", { name: "Beef" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.keyboard.press("Space");
  await expect(protein.getByRole("checkbox", { name: "Beef" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(protein.getByRole("checkbox", { name: "Chicken" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // Enter does not toggle a checkbox (Space does).
  await page.keyboard.press("Enter");
  await expect(protein.getByRole("checkbox", { name: "Beef" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // "None" clears the other choices.
  await protein.getByRole("checkbox", { name: "None" }).click();
  await expect(protein.getByRole("checkbox", { checked: true })).toHaveCount(1);
});
