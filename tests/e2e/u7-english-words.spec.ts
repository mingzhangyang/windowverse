// U7 · English words in the browser: the English starter lights Miss, you
// and ♡ as three units; a word over eight letters blooms as a firework in
// the sky; the editor explains it under the message field; older links
// replay letter by letter.
import { test, expect, type Page } from "@playwright/test";
import { decodeLink, editorReady, openEditorPane, openFresh } from "./helpers";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { OPENING_MS, presentationDuration } from "../../src/engine/animation/presentation";

/** Wait for the asynchronously mirrored link and its expected text.
 * Missing payload is pending; malformed payloads still fail decoding. */
async function waitForTextLink(page: Page, text: string) {
  let matchedUrl = "";
  await expect.poll(async () => {
    const url = page.url();
    if (!/[#&][cp]=[^&]+/.test(new URL(url).hash)) return null;
    const actual = (await decodeLink(url)).scenes[0]!.text;
    if (actual === text) matchedUrl = url;
    return actual;
  }).toBe(text);
  return decodeLink(matchedUrl);
}

/** Seek the paused stage to a content fraction (0..1000), on the presentation axis. */
async function seekTo(page: Page, contentMs: number, fraction: number): Promise<void> {
  const value = Math.round(1000 * (OPENING_MS + contentMs * fraction / 1000) /
    presentationDuration(contentMs, false, true));
  await page.locator("#seek").evaluate((el: HTMLInputElement, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

/** Bright pixels in the top `frac` of the stage (the sky). */
async function skyBrightPixels(page: Page, frac: number): Promise<number> {
  return page.locator("#stage").evaluate((c: HTMLCanvasElement, f) => {
    const ctx = c.getContext("2d")!;
    const h = Math.floor(c.height * f);
    const d = ctx.getImageData(0, 0, c.width, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 560) n++;
    return n;
  }, frac);
}

async function pause(page: Page): Promise<void> {
  const play = page.locator("#btnPlayPause");
  if ((await play.getAttribute("data-playing")) === "true") await play.click();
  await expect(play).toHaveAttribute("data-playing", "false");
}

test.describe("English browser", () => {
  test.use({ locale: "en-US" });

  test("the starter scrolls; per character it lights Miss, you and ♡ as three whole units", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await expect(page.locator("#text")).toHaveValue("Miss you ♡");
    // Scroll is the default; the hint about word units shows only where they apply.
    await expect(page.locator("#pbMode")).toHaveValue("scroll");
    await openEditorPane(page, "write");
    await expect(page.locator("#wordHint")).toBeHidden();
    await expect(page.locator("#text")).toHaveAttribute("aria-describedby", "textError");
    await page.locator("#pbMode").selectOption("per-char");
    const contentMs = 3 * 3000; // three whole units, 3s each
    await expect(page.locator("#clock")).toContainText(`/ ${(presentationDuration(contentMs, false, true) / 1000).toFixed(1)}s`);
    await pause(page);
    const seen: string[] = [];
    for (const v of [150, 480, 820]) {
      await seekTo(page, contentMs, v);
      seen.push((await page.locator("#unitLine").textContent()) ?? "");
    }
    expect(seen.map((s) => s.replace(/^Lighting: /, "").split(" · ")[0])).toEqual(["Miss", "you", "♡"]);
    await openEditorPane(page, "write");
    await expect(page.locator("#wordHint")).toHaveText("English words light up whole; words over 8 letters bloom as fireworks.");
    await expect(page.locator("#text")).toHaveAttribute("aria-describedby", /wordHint/);
    expect((await waitForTextLink(page, "Miss you ♡")).playback.latinUnits).toBe("word");
  });

  test("a word over eight letters blooms as a firework in the sky", async ({ page }) => {
    await page.goto("/?classic");
    await editorReady(page);
    await openEditorPane(page, "write");
    await page.locator("#pbMode").selectOption("per-char");
    await page.locator("#text").fill("wonderful");
    const contentMs = 3000; // one firework unit
    await expect(page.locator("#clock")).toContainText(`/ ${(presentationDuration(contentMs, false, true) / 1000).toFixed(1)}s`);
    await waitForTextLink(page, "wonderful");
    await pause(page);
    await seekTo(page, contentMs, 5);
    const before = await skyBrightPixels(page, 0.4);
    await seekTo(page, contentMs, 640); // hold: the word is written in the sky
    await expect(page.locator("#unitLine")).toContainText("wonderful");
    const during = await skyBrightPixels(page, 0.4);
    expect(during).toBeGreaterThan(before + 400);
    await expect(page.locator("#noteLine")).toHaveText("");
  });
});

test("Chinese editor explains English words under the message field", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "write");
  await page.locator("#pbMode").selectOption("per-char");
  await expect(page.locator("#wordHint")).toHaveText("英文单词会整词点亮，超过 8 个字母的单词以烟花绽放。");
  // Chinese text needs no word units, so the link stays as short as before.
  await page.locator("#text").fill("生日快乐");
  const config = await waitForTextLink(page, "生日快乐");
  expect("latinUnits" in config.playback).toBe(false);
});

test("scrolling English is proportional: close letters, a narrow word space", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "write");
  await expect(page.locator("#pbMode")).toHaveValue("scroll");
  await page.locator("#text").fill("Hello world");
  const config = await waitForTextLink(page, "Hello world");
  expect(config.playback.mode).toBe("scroll");
  expect(config.playback.latinUnits).toBe("word");
  // Square glyphs would take 11 × 16 + 10 × 2 = 196 columns (≈ 26 s with
  // this city); proportional letters need far fewer.
  const total = Number(/\/ ([\d.]+)s/.exec((await page.locator("#clock").textContent()) ?? "")![1]);
  // Keep the original 18.6 s content limit independent of the opening and closing.
  expect(total).toBeLessThan(presentationDuration(18600, config.playback.loop, true) / 1000);
  await expect(page.locator("#noteLine")).toHaveText("");
});

test("an older link with English text still plays letter by letter", async ({ page }) => {
  // Links made before scroll became the default are per-char.
  const base = createDefaultShowConfig();
  const old = { ...base, title: "Hi you", scenes: [{ text: "Hi you" }], playback: { ...base.playback, mode: "per-char" as const } };
  const encoded = await encodeShowConfig(old);
  await openFresh(page, `/#c=${encodeURIComponent(encoded)}`);
  await editorReady(page);
  // 6 graphemes (the space is a short pause), 3 s each
  await expect(page.locator("#clock")).toContainText(`/ ${(presentationDuration(6 * 3000, old.playback.loop, true) / 1000).toFixed(1)}s`);
  expect("latinUnits" in (await waitForTextLink(page, "Hi you")).playback).toBe(false);
});
