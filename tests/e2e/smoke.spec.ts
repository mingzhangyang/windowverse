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

test("share sheet offers link variants, QR and poster export", async ({ page }) => {
  await page.goto("/");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  await expect(page.locator("#shareLinkText")).not.toHaveValue("");
  await expect(page.locator("#shareLinkText")).toHaveValue(/&play=1$/);
  await expect(page.locator("#shareQr")).toBeVisible();
  await page.locator("#shareVariantEdit").click();
  await expect(page.locator("#shareLinkText")).not.toHaveValue(/&play=1$/);
  await expect(page.locator("#posterSize")).toBeVisible();
  await expect(page.locator("#sharePoster")).toBeVisible();
  await page.locator("#shareClose").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
});

test("play link with a corrupt config shows the friendly error, never a blank page", async ({ page }) => {
  await page.goto("/#c=not-a-real-config&play=1");
  await expect(page.locator("#playError")).toBeVisible();
  await expect(page.locator("#playErrorBtn")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
});
