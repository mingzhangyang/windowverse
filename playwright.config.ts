import { defineConfig } from "@playwright/test";

// The repo ships no @types/node; this is the only Node global the config reads.
declare const process: { env: Record<string, string | undefined> };
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  // The UI follows the browser language (src/app/i18n.ts). Most specs assert
  // the Chinese copy, so they run in a zh-CN browser; English specs opt in
  // with test.use({ locale: "en-US" }).
  use: {
    baseURL: "http://localhost:5173", trace: "retain-on-failure", locale: "zh-CN",
    // On Linux, Chromium names a download in the system's character set. Under
    // LANG=C a Chinese file name is lost and the file is called "download".
    launchOptions: { env: { ...process.env, LC_ALL: "C.UTF-8" } },
  },
  webServer: {
    command: "npx vite --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
});
