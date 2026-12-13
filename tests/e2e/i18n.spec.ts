import { test, expect, type Page } from "@playwright/test";
import { editorReady, switchLanguage } from "./helpers";

const CJK = /[㐀-鿿！-～　-〿]/;

/** Visible panel copy, minus places that echo the show's own (Chinese) text and the language toggle (which names the other language). */
async function panelCopy(page: Page): Promise<string> {
  return page.evaluate(() => {
    const panel = document.querySelector("#panel")!.cloneNode(true) as HTMLElement;
    panel.querySelectorAll("#unitLine, #noteLine, #langToggle, textarea, [hidden]").forEach((el) => el.remove());
    return panel.innerText;
  });
}

test.describe("English browser", () => {
  test.use({ locale: "en-US" });

  test("the editor speaks English and can switch to Chinese and back", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle(/^SkyLetter/);
    await expect(page.locator("#writeHeading")).toHaveText("Write");
    await expect(page.locator("#btnShare")).toHaveText("Send");
    await expect(page.locator("#btnPlayPause")).toHaveText(/Pause|Play/);
    await expect(page.locator("#unitLine")).toContainText("Lighting:");
    await expect(page.locator('#themeGrid .theme-card[data-theme="midnight-gold"]')).toContainText("Midnight Gold");
    await expect(page.locator("#text")).toHaveAttribute("placeholder", "e.g. Miss you");
    // English visitors start with an English show, scrolling (the default).
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await expect(page.locator("#pbMode")).toHaveValue("scroll");
    await expect(page.locator("#unitLine")).toContainText(/Lighting: [Misyou♡ ]/);
    await expect(page.locator("#noteLine")).toHaveText("");
    expect(await panelCopy(page)).not.toMatch(CJK);

    const toggle = page.locator("#langToggle");
    await expect(toggle).toHaveText("中文");
    await expect(toggle).toHaveAttribute("lang", "zh-CN");
    await expect(toggle).toHaveAttribute("aria-label", "切换到中文");
    await switchLanguage(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await expect(page.locator("#writeHeading")).toHaveText("写信");
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await expect(page.locator('#themeGrid .theme-card[data-theme="midnight-gold"]')).toContainText("午夜鎏金");
    await expect(page.locator("#unitLine")).toContainText("正在点亮");
    await expect(toggle).toHaveText("English");
    await expect(toggle).toHaveAttribute("lang", "en");
    await expect(toggle).toHaveAttribute("aria-label", "Switch to English");
    // The untouched starter show follows the language.
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await expect(page.locator("#pbMode")).toHaveValue("scroll");

    // The choice sticks across reloads, then switches back cleanly.
    await page.reload();
    await editorReady(page);
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("Send");
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    expect(await panelCopy(page)).not.toMatch(CJK);
  });

  test("text the user wrote, or a show from a link, survives a language switch; Reset uses the current language", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await page.locator("#text").fill("Happy birthday");
    await page.waitForTimeout(600);
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await expect(page.locator("#text")).toHaveValue("Happy birthday");
    await page.locator("#editorOptions > summary").click();
    await page.locator("#btnReset").click();
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await switchLanguage(page);
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await page.locator("#editorOptions > summary").click();
    await page.locator("#btnReset").click();
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");

    // A Chinese sender's default show, opened in English, stays Chinese.
    await page.goto("about:blank");
    await page.goto("/#c=b.AAA");
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await switchLanguage(page);
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
  });

  test("the starter still follows the language after the tab reloads its own mirrored link", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    // The editor mirrors even the untouched starter into the address bar.
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#c=/);
    const enHash = await page.evaluate(() => location.hash);
    await page.reload();
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await switchLanguage(page);
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    // ...and again from the Chinese mirror, the other way round.
    await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(enHash);
    await page.reload();
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await switchLanguage(page);
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
  });

  test("Back/Forward between the starter and an opened link keeps each one's provenance", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#c=/);
    const starterHash = await page.evaluate(() => location.hash);
    // Open a Chinese sender's default show in the same tab (a new entry).
    await page.evaluate(() => { location.hash = "#c=b.AAA"; });
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await page.waitForTimeout(800); // the editor mirrors the link back
    // Back: the untouched starter again, still following the language.
    await page.goBack();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe(starterHash);
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(starterHash);
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("Send");
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await expect.poll(() => page.evaluate(() => location.hash)).toBe(starterHash);
    // Forward: the opened link, which a language switch never replaces.
    await page.goForward();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe("#c=b.AAA");
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("Send");
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    // ...and Back once more still finds the starter's own entry.
    await page.goBack();
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    await switchLanguage(page);
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
  });

  test("a show opened from a link stays put after a reload too", async ({ page }) => {
    await page.goto("about:blank");
    await page.goto("/#c=b.AAA");
    await editorReady(page);
    await page.waitForTimeout(800); // let the editor mirror the link back
    await page.reload();
    await editorReady(page);
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("寄出");
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
    await switchLanguage(page);
    await expect(page.locator("#btnShare")).toHaveText("Send");
    await expect(page.locator("#text")).toHaveValue("我想你了♡");
  });

  test("a play link opens in the recipient's language", async ({ page, browser }) => {
    // The sender uses Chinese...
    const zh = await browser.newContext({ locale: "zh-CN" });
    const sender = await zh.newPage();
    await sender.goto("/?classic");
    await editorReady(sender);
    await sender.locator("#btnShare").click();
    await expect(sender.locator("#shareCopy")).toBeEnabled();
    const playUrl = await sender.locator("#shareLinkText").inputValue();
    await zh.close();
    // ...the recipient's browser is English.
    await page.goto(playUrl);
    await page.getByRole("button", { name: "Open silently" }).click();
    await expect(page.locator("#playChrome")).toBeVisible();
    await expect(page.locator("#playCta")).toHaveText("Write one back ✦");
    await expect(page.locator("#playFs")).toHaveText("Fullscreen");
    await expect(page).toHaveTitle(/· SkyLetter$/);
  });

  test("a broken link explains itself in English", async ({ page }) => {
    await page.goto("/#p=garbage");
    await expect(page.locator("#playError")).toBeVisible();
    await expect(page.locator("#playErrorMsg")).toContainText("can't be opened");
    await expect(page.locator("#playErrorBtn")).toHaveText("Open the editor and light up a city");
  });

  test("share sheet copy is English", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareSheet h2")).toHaveText("Send this letter");
    await expect(page.locator("#shareCopy")).toHaveText("Copy link");
    await expect(page.locator("#sharePoster")).toHaveText("Save poster");
  });
});
