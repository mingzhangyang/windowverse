import { expect, test, type Page } from "@playwright/test";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { decodeLink, editorReady, openFresh } from "./helpers";

const sender = "小北";
const title = "给远方的你";
const body = "晚安";
async function openLetter(page: Page, loop = false, speed = 1) {
  const base = createDefaultShowConfig();
  const payload = await encodeShowConfig({
    ...base, sender, title, scenes: [{ text: body }],
    playback: { ...base.playback, mode: "whole", loop, speed },
  });
  await page.goto("/#p=" + payload + "&letter=1");
  await expect(page.locator("#stageWrap")).toHaveAttribute("data-chapter", "waiting");
  await page.locator("#openSilent").click();
  await expect(page.locator("#playSeek")).toBeEnabled();
}
async function expectSealed(page: Page) {
  await expect(page).toHaveTitle("一封来自城市的信 · 天际来信");
  const tree = await page.locator("body").ariaSnapshot();
  for (const value of [title, body, sender]) expect(tree).not.toContain(value);
  for (const id of ["playReplay", "playSave", "playCta", "playEdit"]) await expect(page.locator("#" + id)).toBeHidden();
}

test("first pass stops on a signed letter, saves a poster and replays without the envelope", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLetter(page);
  await expectSealed(page);
  await expect(page.locator("#playSender")).toHaveText("— " + sender, { timeout: 15000 });
  await expect(page.locator("#playSeek")).toHaveValue("1000");
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "false");
  await expect(page.locator("#bigPlay")).toBeHidden();
  await expect(page.locator("#playReplay")).toBeFocused();
  await expect(page).toHaveTitle(title + " · 天际来信");
  await expect(page.locator("#playCta")).toBeVisible();
  await expect(page.locator("#playEdit")).toBeVisible();
  await page.screenshot({ path: info.outputPath("signature.png") });
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#playSave").click()]);
  expect(download.suggestedFilename()).toBe("skyletter-letter.png");
  await download.saveAs(info.outputPath("poster.png"));
  await expect(page.locator("#playSeek")).toHaveValue("1000");
  await page.locator("#playReplay").click();
  await expect(page.locator("#playToggle")).toBeFocused();
  await expect(page.locator("#envelope")).toBeHidden();
  await expectSealed(page);
});

test("paused skip, drag preview, keyboard seek and visibility changes preserve intent", async ({ page }) => {
  await openLetter(page, false, 0.25);
  const toggle = page.locator("#playToggle");
  const seek = page.locator("#playSeek");
  await toggle.click();
  await page.locator("#playSkip").click();
  await expect(toggle).toHaveAttribute("data-playing", "false");
  await expect(toggle).toBeFocused();
  await expect(page.locator("#stageWrap")).toHaveAttribute("data-chapter", "lightingUp");
  const box = (await seek.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height / 2);
  await expect(seek).toHaveValue("1000");
  await expectSealed(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.up();
  await expect(seek).toHaveValue(/^50[0-5]$/);
  await expectSealed(page);
  const visibility = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await visibility(true);
  await visibility(false);
  await expect(toggle).toHaveAttribute("data-playing", "false");
  await toggle.click();
  for (let i = 0; i < 2; i++) {
    await visibility(true);
    const frozen = await seek.inputValue();
    await page.waitForTimeout(350);
    expect(await seek.inputValue()).toBe(frozen);
    await visibility(false);
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(Number(frozen));
  }
  await expectSealed(page);
  await seek.press("End");
  await expect(page.locator("#playSender")).toContainText(sender);
  await expect(toggle).toHaveAttribute("data-playing", "false");
});

test("explicit loop keeps playing with the first signature and replay restarts the prologue", async ({ page }) => {
  await openLetter(page, true, 2);
  await expect(page.locator("#playSender")).toContainText(sender, { timeout: 12000 });
  const seek = page.locator("#playSeek");
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  const value = await seek.inputValue();
  await expect(seek).not.toHaveValue(value);
  await page.locator("#playToggle").click();
  await seek.press("Home");
  await expect(seek).not.toHaveValue("0");
  await expect(page.locator("#playSkip")).toBeHidden();
  await page.locator("#playReplay").click();
  await expect(page.locator("#playSkip")).toBeVisible();
  await expectSealed(page);
});

test("a new signed share defaults to one pass and can be read statically", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await expect(page.locator("#loop")).not.toBeChecked();
  await page.locator("#sender").fill(sender);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const url = await page.locator("#shareLinkText").inputValue();
  expect(await decodeLink(url)).toMatchObject({ sender, playback: { loop: false } });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openFresh(page, url);
  await expect(page.locator("#envelope")).toBeVisible();
  expect(await page.locator("body").ariaSnapshot()).not.toContain(sender);
  await page.locator("#openRead").click();
  await expect(page.locator("#readerSender")).toContainText(sender);
  await page.keyboard.press("Escape");
  await expect(page.locator("#readerSender")).toBeEmpty();
  await expect(page.locator("#playChrome")).toBeHidden();
});

test("the ending action opens the editor and Back restores the unopened letter", async ({ page }) => {
  await openLetter(page);
  const original = page.url();
  await page.locator("#playSeek").press("End");
  await page.locator("#playCta").click();
  await expect(page).toHaveURL(/#reply=/);
  await expect(page.locator("#text")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(original);
  await expect(page.locator("#envelopeTitle")).toBeFocused();
  await expectSealed(page);
});
