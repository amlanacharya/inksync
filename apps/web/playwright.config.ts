import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests", fullyParallel: true, workers: 2, timeout: 45_000, expect: { timeout: 10_000 }, forbidOnly: !!process.env.CI,
  use: { launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined }, screenshot: "only-on-failure" },
});
