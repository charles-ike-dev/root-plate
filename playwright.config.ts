import { defineConfig, devices } from "@playwright/test";
import { E2E_ADMIN_KEY } from "./e2e/fake-api";
import { COOKIE_NOTICE_KEY } from "./src/lib/site";

const PORT = 3100;

/**
 * Browser tests of the main journeys. The API answers are faked in the browser
 * (see e2e/fake-api.ts), so no API key or network is needed. The app runs as a
 * production build, the same as users get.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries: a flaky test should fail and show up, not pass on a second try.
  retries: 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // A failed run keeps a trace and a screenshot (CI uploads them).
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The cookie notice starts dismissed, so it never sits over what a test clicks;
    // e2e/cookie-notice.spec.ts clears this to test the notice itself.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://127.0.0.1:${PORT}`,
          localStorage: [{ name: COOKIE_NOTICE_KEY, value: "ok" }],
        },
      ],
    },
  },
  projects: [
    {
      name: "mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    // Always build and start fresh, so a leftover server can't serve old code.
    reuseExistingServer: false,
    timeout: 180_000,
    // E2E_DEV_PAGES turns on /dev-components, a page that exists only for these tests.
    // ADMIN_TOKEN: production won't start without one (src/instrumentation.ts).
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      E2E_DEV_PAGES: "1",
      ADMIN_TOKEN: E2E_ADMIN_KEY,
      // An empty Postgres in the server's memory for each run (src/db/index.ts).
      DATABASE_URL: "pglite:memory",
      // Production refuses an embedded database (src/lib/startup-checks.ts) unless told.
      ALLOW_EMBEDDED_DATABASE: "1",
      // Emails are written to data/emails, never sent (lib/email.ts).
      EMAIL_PREVIEW: "1",
    },
  },
});
