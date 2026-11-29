import { defineConfig } from "@playwright/test";

const port = 3211;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "node_modules/.cache/playwright-results",
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: "npm run dev",
    url: `http://localhost:${port}/e/city-workshop`,
    env: { NEXT_PUBLIC_USE_MOCKS: "true", PORT: String(port) },
    timeout: 60_000,
  },
});
