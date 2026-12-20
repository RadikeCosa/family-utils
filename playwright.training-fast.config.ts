import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /training-(fast-baseline|readonly|stopwatch)\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 20_000,
  outputDir: "verification-results/training-fast/browser",
  reporter: "json",
  use: { trace: "retain-on-failure", actionTimeout: 5_000 },
  projects: [
    { name: "fast-mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
    { name: "fast-desktop", use: { viewport: { width: 1440, height: 1000 }, timezoneId: "Asia/Tokyo" } },
    { name: "fast-webkit", testMatch: /training-stopwatch\.spec\.ts/, use: { ...devices["iPhone 13"], defaultBrowserType: "webkit" } },
  ],
});
