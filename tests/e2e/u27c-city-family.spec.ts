import { expect, test } from "@playwright/test";
import { GOLD_LAYOUT, NOIR_LAYOUT, NEON_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT } from "../../src/engine/city/city";
import { decodeSharedShow } from "../../src/sharing/letter";
import { parseShareRoute } from "../../src/sharing/share";
import { openEditorPane } from "./helpers";

for (const [theme, layoutId, label] of [
  ["winter-letter", WINTER_LAYOUT, "雪岸夜车"],
  ["minimal-noir", NOIR_LAYOUT, "静夜留白"],
  ["neon-future", NEON_LAYOUT, "霓虹天轨"],
  ["harbor-lights", HARBOR_LAYOUT, "归航灯塔"],
  ["moonlit-city", MOON_LAYOUT, "月落长阶"],
] as const) {
  test(`${theme} survives sharing and draft restoration`, async ({ page }) => {
    await page.goto("/?renderer=2d");
    await page.locator("#letterText").fill("我想你了");
    await page.locator("#lightCity").click();
    await page.locator("#cityTab").click();
    await page.locator(`#cityChoices button[value="${theme}"]`).click();
    await page.locator("#cityPage summary").click();
    const layout = page.locator("#layoutChoice");
    await expect(layout.locator(`option[value="${GOLD_LAYOUT}"]`)).toBeDisabled();
    await layout.selectOption(layoutId);
    await expect(page.locator("#buildings")).toBeDisabled();
    await page.locator("#sendLetter").click();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    const url = await page.locator("#shareLinkText").inputValue();
    const show = await decodeSharedShow(parseShareRoute(new URL(url).hash).encoded!);
    expect(show.letter).toMatchObject({ cityId: layoutId, theme });
    expect(show.config.city.layout).toBe(layoutId);
    await page.reload();
    await page.locator("#cityTab").click();
    await expect(layout).toHaveValue(layoutId);
    await page.locator('#cityChoices button[value="midnight-gold"]').click();
    await expect(layout).toHaveValue(WATERFRONT_LAYOUT);
    await expect(page.locator("#buildings")).toBeDisabled();
  });

  test(`classic editor releases ${theme} layout on theme change`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 900, height: 600 });
    await page.goto("/?classic&renderer=webgl");
    const stage = page.locator("#stage");
    test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "WebGL2 unavailable");
    await expect(stage).toHaveAttribute("data-renderer", "webgl2", { timeout: 30000 });
    const play = page.locator("#btnPlayPause");
    if (await play.getAttribute("data-playing") === "true") await play.click();
    await openEditorPane(page, "scene", true);
    const layout = page.locator("#layout");
    await page.locator(`#themeGrid [data-theme="${theme}"]`).click();
    await layout.selectOption(layoutId);
    await expect(page.locator("#metaLine")).toContainText(label);
    await expect(stage).toHaveAttribute("data-renderer", "webgl2");
    await expect(page.locator("#buildingCount")).toBeDisabled();
    await page.locator('#themeGrid [data-theme="midnight-gold"]').click();
    await expect(layout).toHaveValue("skyline");
    await expect(page.locator("#buildingCount")).toBeEnabled();
  });
}
