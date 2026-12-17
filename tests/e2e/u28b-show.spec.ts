import { expect, test } from "@playwright/test";
import { createLetter, letterConfig } from "../../src/letter/document";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { GOLD_LAYOUT } from "../../src/engine/city/city";

for (const silent of [true, false]) {
  test("U28b skip, seek and replay " + (silent ? "silently" : "with audio"), async ({ page }) => {
    const letter = createLetter(["我想你了"], 20261129);
    letter.cityId = GOLD_LAYOUT;
    letter.textFit = "1";
    letter.camera.track = "2";
    letter.sender = "北";
    letter.aspectRatio = silent ? "9:16" : "16:9";
    await page.goto("/?renderer=2d#l=" + await encodeShowConfig(letterConfig(letter)));
    await page.locator(silent ? "#openSilent" : "#openSound").click();
    await expect(page.locator("#playSound")).toHaveAttribute("aria-pressed", String(!silent));
    const seek = page.locator("#playSeek");
    const skip = page.locator("#playSkip");
    await skip.click();
    await expect(skip).toBeHidden();
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThanOrEqual(385);
    await seek.press("Home");
    await expect(skip).toBeVisible();
    await seek.press("End");
    await page.locator("#playReplay").click();
    await expect(skip).toBeVisible();
    await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  });
}
