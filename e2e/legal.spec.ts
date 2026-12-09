import { expect, test } from "@playwright/test";

/*
 * The legal pages (ROO-112). They are 404s until LEGAL_PAGES_READY; the browser tests'
 * build (E2E_DEV_PAGES) shows them, on the drafts, to check the layout.
 */
for (const [url, title] of [
  ["/privacy", "Privacy policy"],
  ["/terms", "Terms"],
  ["/refunds", "Refund policy"],
] as const) {
  test(`${url} shows its title, its last update and its sections`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(title));
    await expect(page.getByText(/^Last updated: /)).toBeVisible();
    expect(await page.getByRole("main").getByRole("heading", { level: 2 }).count()).toBeGreaterThan(
      3,
    );
    // Not indexed while they are drafts (LEGAL_PAGES_READY off: the page is only shown here,
    // in the browser tests' build); once live, nothing stops them being indexed.
    const robots = page.locator('meta[name="robots"]');
    if (await robots.count()) await expect(robots).toHaveAttribute("content", /noindex/);
  });
}
