import { test, expect } from "@playwright/test";

test("edited text is applied on Replay and Play; empty segmentation cannot share", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  await page.locator("#text").fill("A");
  await page.locator("#replay").click();
  await expect(page.locator("#unit")).toContainText("A");
  await page.locator("#pause").click();
  await page.locator("#text").fill("B");
  await page.locator("#play").click();
  await expect(page.locator("#unit")).toContainText("B");
  await page.locator("#pbMode").selectOption("per-word");
  await page.locator("#separator").fill("|");
  await page.locator("#text").fill("|");
  await page.locator("#replay").click();
  await expect(page.locator("#status")).toContainText("no playback segments");
  await page.locator("#share").click();
  await expect(page.locator("#status")).toContainText("Cannot share");
});

test("non-loop completion stops at 100 percent", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#unit")).not.toHaveText("");
  await page.locator("#loop").uncheck();
  await page.locator("#text").fill("A");
  await page.locator("#speed").selectOption("2");
  await page.locator("#replay").click();
  await expect(page.locator("#seek")).toHaveValue("1000", { timeout: 10000 });
  await expect(page.locator("#unit")).toContainText("done");
});
