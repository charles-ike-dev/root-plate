import { expect, test, type Page } from "@playwright/test";

/** Opens the landing page and waits until it has hydrated (its links are client links). */
async function open(page: Page) {
  await page.goto("/welcome");
  await page.waitForSelector("header a[data-ready]");
}

/** The hero (its "Analyse a meal" is repeated by the closing band). */
const hero = (page: Page) =>
  page.getByRole("region", { name: "Good health starts from your plate." });

/* The landing page's navigation and hero (ROO-114 · 56.1), at /welcome for now. */

// Scrolling jumps rather than glides, so positions can be measured at once.
test.use({ reducedMotion: "reduce" });

const SECTIONS = [
  ["How it works", "how-it-works"],
  ["Features", "features"],
  ["About the estimates", "estimates"],
  ["Pricing", "pricing"],
  ["FAQ", "faq"],
] as const;

test("the headline is the page's only h1", async ({ page }) => {
  await open(page);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Good health starts from your plate.",
  );
});

test("each section link scrolls to its block, clear of the sticky navigation", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "The section links show on desktop only.");
  await open(page);
  // Room below the last block, so every block can reach the top.
  await page.addStyleTag({ content: "main { padding-bottom: 100vh }" });
  const nav = page.getByRole("navigation", { name: "Sections" });
  const bar = (await page.locator("header").boundingBox())!;
  for (const [label, id] of SECTIONS) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    const heading = page.locator(`#${id} h2`);
    await expect(heading).toBeInViewport();
    // Its top just below the bar (the page's scroll padding is the bar's height).
    const box = (await page.locator(`#${id}`).boundingBox())!;
    expect(Math.abs(box.y - bar.height), label).toBeLessThan(2);
  }
});

test("a control reached with the keyboard is never under the sticky bar", async ({ page }) => {
  await open(page);
  await page.addStyleTag({ content: "main { padding-bottom: 100vh }" });
  const before = hero(page).getByRole("link", { name: "Analyse a meal" });
  const button = page.getByRole("link", { name: "See how it works" });
  // Focus just before it, then the page scrolled so it sits just under the bar (on screen,
  // covered), then Tab: the browser must scroll it clear of the bar.
  await before.evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
  const top = await button.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((y) => window.scrollTo(0, y - 10), top);
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const bar = (await page.locator("header").boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
});

test("'See how it works' scrolls to How it works and takes focus there", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "See how it works" }).click();
  await expect(page).toHaveURL(/#how-it-works$/);
  await expect(page.locator("#how-it-works h2")).toBeInViewport();
  await expect(page.locator("#how-it-works")).toBeFocused();
});

test("a section link clicked again scrolls again; a new-tab click leaves focus alone", async ({
  page,
}) => {
  await open(page);
  const link = page.getByRole("link", { name: "See how it works" });
  await link.click();
  await expect(page.locator("#how-it-works h2")).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await link.click();
  await expect(page.locator("#how-it-works h2")).toBeInViewport();
  await expect(page.locator("#how-it-works")).toBeFocused();
  // The wordmark goes back to the top.
  await page.getByRole("banner").getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  // A click that opens a new tab doesn't move focus here.
  await page.evaluate(() => window.scrollTo(0, 0));
  await link.focus();
  const [opened] = await Promise.all([
    page.context().waitForEvent("page"),
    link.click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await opened.close();
  await expect(link).toBeFocused();
});

test("a block reached from the keyboard shows a focus ring", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "See how it works" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#how-it-works")).toBeFocused();
  await expect(page.locator("#how-it-works")).toHaveCSS("outline-style", "solid");
});

test("Back from the analysis onto a section shows the landing page again", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "See how it works" }).click();
  await expect(page).toHaveURL(/#how-it-works$/);
  await page.getByRole("banner").getByRole("link", { name: "Try it free" }).click();
  await page.waitForSelector("main[data-ready]");
  await page.goBack();
  await expect(page).toHaveURL(/\/welcome#how-it-works$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Good health starts from your plate.",
  );
  // Where the reader was: the block in the address.
  await expect(page.locator("#how-it-works h2")).toBeInViewport();
});

test("'Analyse a meal' and 'Try it free' start the guest analysis; no 'Sign in' yet", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("banner").getByRole("link", { name: "Try it free" })).toHaveAttribute(
    "href",
    "/",
  );
  // The sign-in page doesn't exist yet (SIGN_IN_READY, ROO-67).
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await hero(page).getByRole("link", { name: "Analyse a meal" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForSelector("main[data-ready]");
  await expect(
    page.getByRole("button", { name: /No photo\? Answer a few questions/ }),
  ).toBeVisible();
});

test("the hero image keeps its place while it loads", async ({ page }) => {
  // Hold the image back, so its box is measured before it arrives.
  let release = () => {};
  const held = new Promise<void>((go) => (release = go));
  await page.route("**/_next/image**", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/welcome", { waitUntil: "domcontentloaded" });
  const image = page.getByRole("img", { name: /Rootplate on a phone/ });
  const box = page.locator("main img").first().locator("..");
  // Measured once the page's styles and font apply (they size and place the box), the
  // image still held.
  await expect(box).toHaveCSS("aspect-ratio", "328 / 592");
  await page.evaluate(() => document.fonts.ready);
  const before = (await box.boundingBox())!;
  const width = Math.min(328, page.viewportSize()!.width - 32);
  expect(Math.round(before.width)).toBe(width);
  expect(Math.round(before.height)).toBe(Math.round((width * 592) / 328));
  release();
  await expect(image).toHaveJSProperty("complete", true);
  await expect(image).not.toHaveJSProperty("naturalWidth", 0); // loaded, not broken
  expect(await box.boundingBox()).toEqual(before);
});

test("the feature cards stack in one column on phones, three to a row on desktop", async ({
  page,
}, info) => {
  await open(page);
  const cards = page.locator("#features li");
  await expect(cards).toHaveCount(6);
  const lefts = new Set(
    await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x))),
  );
  expect(lefts.size).toBe(info.project.name === "desktop" ? 3 : 1);
});

test("the navigation lists the blocks in the page's order", async ({ page }) => {
  await open(page);
  const onPage = await page
    .locator("main section[data-landing-section]")
    .evaluateAll((els) => els.map((el) => el.id));
  expect(onPage).toEqual(SECTIONS.map(([, id]) => id));
});

test("'About the estimates' links from elsewhere find the note at every width", async ({
  page,
}) => {
  await page.goto("/welcome#about-the-estimates");
  // Once the font and the hero image have settled, jump again (they can move the page).
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("img", { name: /Rootplate on a phone/ })).toHaveJSProperty(
    "complete",
    true,
  );
  await page.evaluate(() => document.getElementById("about-the-estimates")?.scrollIntoView());
  const note = page.locator("#about-the-estimates");
  await expect(note).toBeVisible();
  await expect(note).toContainText("20 to 40 per cent");
  // The band's heading shows, not just part of it.
  await expect(note.getByRole("heading")).toBeInViewport({ ratio: 1 });
});

test("the pricing block shows both plans in US dollars, with buttons that go somewhere", async ({
  page,
}) => {
  await open(page);
  const block = page.locator("#pricing");
  const free = block
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Free" }) });
  const plus = block
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Plus" }) });
  await expect(free).toContainText("$0");
  await expect(plus).toContainText("$4.99");
  // No "Most popular" claim before Plus can be bought.
  await expect(plus).not.toContainText("Most popular");
  // Until sign-up exists (ROO-66, SIGN_UP_READY): Free starts the guest analysis, Plus isn't offered yet.
  await expect(free.getByRole("link", { name: "Try it free" })).toHaveAttribute("href", "/");
  // A Button with an href is a link: neither role may offer Plus yet.
  await expect(plus.getByRole("link", { name: "Get Plus" })).toHaveCount(0);
  await expect(plus.getByRole("button", { name: "Get Plus" })).toHaveCount(0);
  await expect(plus).toContainText("Plus is coming with accounts");
  await expect(free).toContainText("Your first meal free, no account needed");
});

test("a FAQ question (a native disclosure) opens and closes with the keyboard", async ({
  page,
}) => {
  await open(page);
  const item = page.locator("#faq details").first();
  const question = item.locator("summary");
  await expect(item).toHaveAttribute("open", "");
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(item).not.toHaveAttribute("open");
  await page.keyboard.press("Space");
  await expect(item).toHaveAttribute("open", "");
});

test("the landing footer stands in for the shell's, on phones and desktop", async ({ page }) => {
  await open(page);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const footer = page.getByRole("contentinfo");
    await expect(footer, `${width}px`).toHaveCount(1);
    await expect(footer).toBeVisible();
    await expect(footer).toContainText("Estimates for general information only");
    await expect(footer.getByRole("link", { name: "How it works" })).toBeVisible();
  }
});

test("a shared link shows the title, text and image; private pages ask not to be indexed", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const meta = (key: string) =>
    page.locator(`meta[property="${key}"], meta[name="${key}"]`).first();
  // Next fills og:title from the page's own title (the shared block sets none, see layout).
  await expect(page).toHaveTitle(/Good health starts from your plate/);
  await expect(meta("og:title")).toHaveAttribute("content", await page.title());
  await expect(meta("og:description")).toHaveAttribute("content", /photo of a meal/);
  await expect(meta("twitter:card")).toHaveAttribute("content", "summary_large_image");
  const image = await meta("og:image").getAttribute("content");
  const res = await request.get(new URL(image!).pathname);
  expect(res.headers()["content-type"]).toBe("image/png");
  await page.goto("/admin/corrections");
  await expect(meta("robots")).toHaveAttribute("content", /noindex/);
});
