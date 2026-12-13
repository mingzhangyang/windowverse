import { test, expect } from "@playwright/test";
import { decodeLink, editorReady, editorShareLink, expectThemeInventory, openEditorPane } from "./helpers";

test("U2: every theme has a real decoded cover and existing theme selection stays authoritative", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "scene");
  const cards = page.locator("#themeGrid .theme-card");
  await expectThemeInventory(page);
  for (const card of await cards.all()) {
    await card.scrollIntoViewIfNeeded();
    const img = card.locator("img");
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth === 384 && el.naturalHeight === 216)).toBe(true);
  }
  const winter = page.locator('[data-theme="winter-letter"]');
  await winter.click();
  await expect(winter).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#themeGrid .theme-card[aria-pressed=true]")).toHaveCount(1);
  await page.locator("#panelScroll").evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath("u2-scene-desktop.png") });
  await page.locator("#themeGrid").screenshot({ path: testInfo.outputPath("u2-theme-covers.png") });
  const config = await decodeLink(await editorShareLink(page));
  expect(config.theme).toBe("winter-letter");
  expect(config.playback.preset).toBe("poetic-night");
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditorPane(page, "scene");
  await page.locator("#panelScroll").evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath("u2-scene-mobile.png") });
});

test("U2: preset cards apply the existing triple; preview does not change the saved show", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "motion");
  await page.locator('[data-preset="future-pulse"]').click();
  await expect(page.locator("#preset")).toHaveValue("future-pulse");
  await expect(page.locator("#enterFx")).toHaveValue("radar-scan");
  await expect(page.locator("#holdFx")).toHaveValue("stroke-flow");
  await expect(page.locator("#exitFx")).toHaveValue("reverse-scan");
  const before = await decodeLink(await editorShareLink(page));
  await page.locator("#previewMotion").click();
  await expect(page.locator("#motionPreview")).toHaveAttribute("data-preview-state", "playing", { timeout: 10000 });
  await expect(page.locator("#motionPreviewCanvas")).toBeVisible();
  await expect(page.locator("#motionPreview")).toHaveAttribute("data-preview-state", "finished", { timeout: 10000 });
  await page.screenshot({ path: testInfo.outputPath("u2-motion-desktop.png") });
  const after = await decodeLink(await editorShareLink(page));
  expect(after).toEqual(before);
  await openEditorPane(page, "motion", true);
  await page.locator("#enterFx").selectOption("fade-in");
  await expect(page.locator("#presetCustom")).toBeVisible();
  await page.locator('[data-preset="future-pulse"]').click();
  await expect(page.locator("#presetCustom")).toBeHidden();
  await expect(page.locator("#enterFx")).toHaveValue("radar-scan");
});

test("U2: mobile preview is cancelled on pane change and reduced motion draws only a still", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "motion");
  await page.locator("#previewMotion").click();
  await expect(page.locator("#motionPreview")).toHaveAttribute("data-preview-state", "playing", { timeout: 10000 });
  await openEditorPane(page, "write");
  await expect(page.locator("#motionPreview")).toHaveAttribute("data-preview-state", "idle");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openEditorPane(page, "motion");
  await page.locator("#previewMotion").click();
  await expect(page.locator("#motionPreview")).toHaveAttribute("data-preview-state", "static", { timeout: 10000 });
  await expect(page.locator("#motionPreviewCanvas")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("u2-motion-mobile.png") });
});

test("U2: mode-specific advanced settings preserve values when hidden", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  // Scroll is the default mode: its direction setting is shown.
  await expect(page.locator("#pbMode")).toHaveValue("scroll");
  await page.locator("#pbMode").selectOption("per-char");
  await expect(page.locator("#writeAdvanced")).toBeHidden();
  await page.locator("#pbMode").selectOption("per-word");
  await openEditorPane(page, "write", true);
  await page.locator("#separator").fill("|");
  await page.locator("#separator").dispatchEvent("change");
  await expect(page.locator("#scrollDir")).toBeHidden();
  await page.locator("#pbMode").selectOption("scroll");
  await expect(page.locator("#separator")).toBeHidden();
  await page.locator("#scrollDir").selectOption("btt");
  await page.locator("#pbMode").selectOption("whole");
  await expect(page.locator("#writeAdvanced")).toBeHidden();
  await page.locator("#pbMode").selectOption("per-word");
  await expect(page.locator("#separator")).toHaveValue("|");
  await page.locator("#pbMode").selectOption("scroll");
  await expect(page.locator("#scrollDir")).toHaveValue("btt");
});
