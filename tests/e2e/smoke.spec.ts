import { test, expect } from "@playwright/test";

test("editor loads with stage, transport and all control groups", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#text")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await expect(page.locator("#seek")).toBeVisible();
  await expect(page.locator("#themeGrid .theme-card")).toHaveCount(6);
  await expect(page.locator("#aspectSeg button")).toHaveCount(4);
  await expect(page.locator("#preset")).toBeVisible();
  await expect(page.locator("#weatherKind")).toBeVisible();
  await expect(page.locator("#camera")).toBeVisible();
});

test("mobile viewport collapses the panel into a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/");
  await expect(page.locator("#stage")).toBeVisible();
  await expect(page.locator("#btnPlayPause")).toBeVisible();
  await page.locator("#sheetHandle").click();
  await expect(page.locator("#text")).toBeVisible();
});
