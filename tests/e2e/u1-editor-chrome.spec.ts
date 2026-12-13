import { test, expect } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

test("U1 desktop pane navigation preserves one editor state and exposes sharing", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.locator("#pane-write")).toBeVisible();
  await page.locator("#text").fill("A quiet city");
  await openEditorPane(page, "scene", true);
  await page.locator("#seed").fill("42");
  await page.locator("#seed").dispatchEvent("change");
  await openEditorPane(page, "motion", true);
  await page.locator("#speed").selectOption("1.5");
  await openEditorPane(page, "write");
  await expect(page.locator("#text")).toHaveValue("A quiet city");
  await expect(page.locator("#seed")).toHaveValue("42");
  await expect(page.locator("#speed")).toHaveValue("1.5");
  await expect(page.locator("#headerActions #btnShare")).toBeVisible();
  await expect(page.locator("#stageWrap #transport")).toBeVisible();
});

test("U1 mobile dock exposes only the active pane, and Escape restores focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.locator("#panelScroll")).toBeHidden();
  await expect(page.locator("#editorNav #btnShare")).toBeVisible();
  await openEditorPane(page, "scene");
  await expect(page.locator("#pane-write")).toBeHidden();
  await expect(page.locator("#pane-motion")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#panelScroll")).toBeHidden();
  await expect(page.locator('[data-pane="scene"]')).toBeFocused();
  await expect(page.locator('[data-pane="scene"]')).toHaveAttribute("aria-expanded", "false");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator("#pane-scene")).toBeVisible();
  await expect(page.locator("#headerActions #btnShare")).toBeVisible();
  await expect(page.locator("#btnShare")).toHaveCount(1);
});
