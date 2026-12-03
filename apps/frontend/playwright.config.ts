import { defineConfig } from "@playwright/test";

const port = 3211;

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "**/integration/**",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  outputDir: "node_modules/.cache/playwright-results",
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: `next dev --port ${port}`,
    url: `http://localhost:${port}/e/city-workshop`,
    env: { NEXT_PUBLIC_USE_MOCKS: "true" },
    timeout: 60_000,
  },
});
