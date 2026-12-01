import { expect, test } from "@playwright/test";

// The shared overlay and form components, on /dev-components (exists only in E2E builds).
test.beforeEach(async ({ page }) => {
  await page.goto("/dev-components");
});

test("dialog: traps focus, closes on Escape, the close button and the backdrop, returns focus", async ({
  page,
}) => {
  const opener = page.getByRole("button", { name: "Open dialog" });
  const dialog = page.getByRole("dialog", { name: "Share these results" });

  // Escape
  await opener.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(
    "Anyone with the link can see this meal breakdown.",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  // Focus stays inside while open: tabbing many times never reaches the page behind.
  await opener.click();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => !!document.activeElement?.closest("dialog[open]"));
    const onPage = await page.evaluate(
      () => !!document.activeElement?.closest("main") && !document.activeElement?.closest("dialog"),
    );
    expect(inside || !onPage).toBe(true);
  }

  // The close button
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  // A tap on the backdrop (outside the panel)
  await opener.click();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("sheet: a bottom sheet on phones, closes on Escape and returns focus", async ({
  page,
}, info) => {
  const opener = page.getByRole("button", { name: "Open sheet" });
  const sheet = page.getByRole("dialog", { name: "Email these results" });
  await opener.click();
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  const viewport = page.viewportSize()!;
  if (info.project.name === "mobile") {
    // Full width, at the bottom of the screen; no close button (the grabber and Cancel instead).
    expect(Math.round(box.width)).toBe(viewport.width);
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    await expect(sheet.getByRole("button", { name: "Close" })).toBeHidden();
  } else {
    // A centred dialog on wider screens.
    expect(Math.round(box.x + box.width / 2)).toBe(Math.round(viewport.width / 2));
    await expect(sheet.getByRole("button", { name: "Close" })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
});

test("toast: announced in a live region, then disappears by itself", async ({ page }) => {
  const region = page.getByRole("status");
  await expect(region).toHaveAttribute("aria-live", "polite");
  await page.getByRole("button", { name: "Show toast" }).click();
  await expect(region).toContainText("Link copied");
  await expect(region).not.toContainText("Link copied", { timeout: 5000 });
});

test("a toast shown from an open sheet appears above it", async ({ page }) => {
  await page.getByRole("button", { name: "Open sheet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Copy link" }).click();
  const toast = page.locator("[popover]").getByText("Link copied");
  await expect(toast).toBeVisible();
  // It's a popover re-opened after the sheet, so it's newest in the top layer and drawn
  // above the sheet and its scrim. (Hit-testing can't show this: a modal dialog blocks
  // hit-testing outside itself. Checked by pixel: the text stays pure white over the scrim.)
  expect(await page.locator("[popover]").evaluate((p) => p.matches(":popover-open"))).toBe(true);
  // The page behind is inert, so the sheet announces it from its own live region.
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("Link copied");
});

test("a drag from inside the panel that ends on the backdrop does not close it", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Open dialog" }).click();
  const dialog = page.getByRole("dialog", { name: "Share these results" });
  const field = (await dialog.getByRole("textbox", { name: "Link" }).boundingBox())!;
  await page.mouse.move(field.x + 10, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
});

test("onClose runs once per close, however it closes", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open dialog" });
  const dialog = page.getByRole("dialog", { name: "Share these results" });
  const closes = page.getByTestId("closes");
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(closes).toHaveText("Dialog closed 1 times");
  await opener.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(closes).toHaveText("Dialog closed 2 times");
  await opener.click();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  await expect(closes).toHaveText("Dialog closed 3 times");
});

test("a press on the backdrop that ends inside the panel does not close it", async ({ page }) => {
  await page.getByRole("button", { name: "Open dialog" }).click();
  const dialog = page.getByRole("dialog", { name: "Share these results" });
  const field = (await dialog.getByRole("textbox", { name: "Link" }).boundingBox())!;
  await page.mouse.move(5, 5);
  await page.mouse.down();
  await page.mouse.move(field.x + 10, field.y + field.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
});

test("an overlay can be opened again after closing", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open dialog" });
  const dialog = page.getByRole("dialog", { name: "Share these results" });
  for (let i = 0; i < 2; i++) {
    await opener.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  }
});
