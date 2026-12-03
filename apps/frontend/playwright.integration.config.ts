import { defineConfig } from "@playwright/test";

const port = 3212;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e/integration",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: "node_modules/.cache/playwright-integration-results",
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: `next dev --port ${port}`,
    url: baseURL,
    env: { NEXT_PUBLIC_USE_MOCKS: "false" },
    timeout: 90_000,
  },
});
