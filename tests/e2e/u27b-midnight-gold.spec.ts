import { expect, test } from "@playwright/test";
import { GOLD_LAYOUT, WINTER_LAYOUT } from "../../src/engine/city/city";
import { decodeSharedShow } from "../../src/sharing/letter";
import { parseShareRoute } from "../../src/sharing/share";
import { editorReady, openEditorPane } from "./helpers";

test("Golden Quay survives a shared letter and releases building count on theme change", async ({ page }) => {
  await page.goto("/?renderer=2d");
  await page.locator("#letterText").fill("我想你了");
  await page.locator("#lightCity").click();
  await page.locator("#cityTab").click();
  await page.locator("#cityPage summary").click();
  const layout = page.locator("#layoutChoice");
  const count = page.locator("#buildings");
  await layout.selectOption(GOLD_LAYOUT);
  await expect(count).toBeDisabled();
  await page.locator("#frameChoice").selectOption("4:5");
  await page.locator("#sendLetter").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  const show = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
  expect(show.letter).toMatchObject({ cityId: GOLD_LAYOUT, aspectRatio: "4:5", textFit: "1" });
  expect(show.config.camera).toEqual({ mode: "auto", track: "2" });
  expect(show.config.city).toMatchObject({ layout: GOLD_LAYOUT, textFit: "1" });
  await page.reload();
  await page.locator("#cityTab").click();
  await expect(layout).toHaveValue(GOLD_LAYOUT);
  await page.locator('#cityChoices button[value="winter-letter"]').click();
  await expect(layout).toHaveValue(WINTER_LAYOUT);
  await expect(count).toBeDisabled();
  // A painting has no city of its own.
  await page.locator('#cityChoices button[value="painted-night"]').click();
  await expect(layout).toHaveValue("follow");
  await expect(count).toBeEnabled();
  await expect(count).toHaveValue(String(show.letter!.buildingCount));
});

test("classic editor can return from Golden Quay to the original skyline", async ({ page }) => {
  await page.goto("/?classic&renderer=2d");
  await editorReady(page);
  await openEditorPane(page, "scene", true);
  const layout = page.locator("#layout");
  await layout.selectOption(GOLD_LAYOUT);
  await expect(page.locator("#buildingCount")).toBeDisabled();
  await expect(page.locator("#metaLine")).toContainText("鎏金水岸");
  await layout.selectOption("skyline");
  await expect(page.locator("#buildingCount")).toBeEnabled();
  await expect(page.locator("#metaLine")).toContainText("天际线");
});
