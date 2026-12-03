import { defineConfig } from "@playwright/test";

// The repo ships no @types/node; this is the only Node global the config reads.
declare const process: { env: Record<string, string | undefined> };
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure" },
  webServer: {
    command: "npx vite --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
});
