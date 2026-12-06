import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests. They need a database and a built app:
 *   DATABASE_URL=... node scripts/migrate.mjs && npm run build && npx playwright install chromium
 *   npm run test:e2e
 * Browsers are not downloaded in the build sandbox, so these specs are written
 * but were not executed there — see DEVELOPMENT_STATUS.md.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.APP_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npx next start -p 3100",
    url: "http://localhost:3100/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { SESSION_COOKIE_SECURE: "false" },
  },
});
