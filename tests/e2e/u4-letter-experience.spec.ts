import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { editorReady, decodeLink, openEditorPane } from "./helpers";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { DEFAULT_FONT_ID } from "../../src/engine/glyph/glyph";
import { encodeShowConfig } from "../../src/sharing/codec/codec";
import { encodeQr } from "../../src/sharing/qr/qr";

function pngSize(path: string): [number, number] {
  const bytes = readFileSync(path);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(0)).toBe(0x89504e47);
  return [view.getUint32(16), view.getUint32(20)];
}

test("U4 send panel: frozen artwork, exact recipient preview, both poster sizes and cleanup", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#btnPlayPause").click();
  await page.locator("#seek").evaluate((el: HTMLInputElement) => {
    el.value = "100";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  const artwork = page.locator("#shareArtwork");
  await expect(artwork).toBeVisible();
  const play = await page.locator("#shareLinkText").inputValue();
  const preview = page.locator("#sharePreview");
  await expect(preview).toHaveAttribute("href", play);
  await expect(preview).toHaveAttribute("target", "_blank");
  const pixels = await artwork.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await page.locator("#shareVariantEdit").click();
  await expect(page.locator("#shareLinkText")).toHaveValue(/#c=/);
  await expect(preview).toHaveAttribute("href", play);
  await page.locator("#shareVariantPlay").click();
  await page.screenshot({ path: info.outputPath("u4-send-desktop.png") });
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#sharePoster").click()]);
  expect(download.suggestedFilename()).toBe("skyletter-poster-4x5.png");
  const tall = info.outputPath("u4-poster-4x5.png");
  await download.saveAs(tall);
  expect(pngSize(tall)).toEqual([1080, 1350]);
  await page.locator("#posterSize").selectOption("1:1");
  const [square] = await Promise.all([page.waitForEvent("download"), page.locator("#sharePoster").click()]);
  const squarePath = info.outputPath("u4-poster-square.png");
  await square.saveAs(squarePath);
  expect(pngSize(squarePath)).toEqual([1080, 1080]);
  expect(await artwork.evaluate((el: HTMLCanvasElement) => el.toDataURL())).toBe(pixels);
  await page.locator("#shareClose").click();
  await expect(artwork).toBeHidden();
  expect(await artwork.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual([1, 1]);
  await expect(page.locator("#btnShare")).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  await page.screenshot({ path: info.outputPath("u4-send-mobile.png") });
});

test("U4 recipient: portrait canvas is clear of chrome, reduced motion starts paused and edit keeps payload", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const cfg = { ...createDefaultShowConfig(), title: "For you", scenes: [{ text: "A" }], aspectRatio: "9:16" };
  const payload = await encodeShowConfig(cfg);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#p=" + encodeURIComponent(payload));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect(page.locator("#bigPlay")).toBeVisible();
  await expect(page.locator("#playTitle")).toHaveText("For you");
  await expect(page.locator("#playProgress")).toHaveAttribute("aria-valuenow", "0");
  // U9: on a phone the letter is full bleed; header and controls may float
  // over the stage's sky and water but stay clear of the band with text.
  await expect(page.locator("#stage")).toHaveAttribute("data-text-band", /,/);
  const [textTop, textBottom] = (await page.locator("#stage").getAttribute("data-text-band"))!.split(",").map(Number) as [number, number];
  const stage = (await page.locator("#stage").boundingBox())!;
  const header = (await page.locator("#playLetterHeader").boundingBox())!;
  const footer = (await page.locator("#playChrome").boundingBox())!;
  expect(stage.y + textTop * stage.height).toBeGreaterThanOrEqual(header.y + header.height - 1);
  expect(stage.y + textBottom * stage.height).toBeLessThanOrEqual(footer.y + 1);
  expect(stage.y).toBeGreaterThanOrEqual(0);
  expect(stage.y + stage.height).toBeLessThanOrEqual(844 + 1);
  expect(stage.width / stage.height).toBeCloseTo(9 / 16, 2);
  await page.screenshot({ path: info.outputPath("u4-recipient-paused.png") });
  await page.locator("#bigPlay").click();
  await expect(page.locator("#bigPlay")).toBeHidden();
  await expect.poll(async () => Number(await page.locator("#playProgress").getAttribute("aria-valuenow"))).toBeGreaterThan(10);
  await page.screenshot({ path: info.outputPath("u4-recipient-portrait.png") });
  await page.locator("#playToggle").click();
  await expect(page.locator("#bigPlay")).toBeVisible();
  await page.locator("#playEdit").click();
  await expect(page.locator("#text")).toHaveValue("A");
  expect(await page.evaluate(() => history.state.letterDraft.base)).toEqual(cfg);
  await editorReady(page);
  await openEditorPane(page, "scene");
  await expect(page.locator('[data-aspect="9:16"]')).toHaveAttribute("aria-pressed", "true");
});

test.describe("dense recipient QR at DPR 1", () => {
  test.use({ viewport: { width: 320, height: 844 }, deviceScaleFactor: 1 });

  test("keeps every QR module and quiet zone visible, with a copy fallback if too narrow", async ({ page }, info) => {
    const base = createDefaultShowConfig();
    const chars = [..."ABCDEFGHI"];
    // High-entropy, deterministic incoming glyph snapshots make a dense but
    // valid recipient link independently of installed fonts or network speed.
    let seed = 0x31415926;
    const cfg = {
      ...base, title: chars.join(""), scenes: chars.map(text => ({ text })),
      // 16-size snapshots belong to a 16-matrix show (the default is 24).
      typography: { matrixSize: 16, letterSpacing: 2, lineSpacing: 2 },
      glyphSnapshots: chars.map(char => ({
        char, size: 16, width: 16, height: 16, fontId: DEFAULT_FONT_ID, glyphVersion: base.glyphVersion,
        data: Array.from({ length: 256 }, () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return (seed >>> 28) / 15;
        }),
      })),
    };
    await page.goto("/#c=" + encodeURIComponent(await encodeShowConfig(cfg)));
    await editorReady(page);
    await page.locator("#btnShare").click();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    const play = await page.locator("#shareLinkText").inputValue();
    expect((await decodeLink(play)).glyphSnapshots).toHaveLength(chars.length);
    const modules = encodeQr(play).size + 8;
    expect(modules).toBeGreaterThan(140); // old 53% rule gave only ~131px
    const qr = page.locator("#shareQr");
    const caption = page.locator("#qrBlock .qr-copy");
    const fallback = page.locator("#qrBlock .qr-size-note");
    await expect(qr).toBeVisible();
    await qr.scrollIntoViewIfNeeded();
    const box = (await qr.boundingBox())!;
    const block = (await page.locator("#qrBlock").boundingBox())!;
    expect(await qr.evaluate(() => devicePixelRatio)).toBe(1);
    expect(box.width).toBeGreaterThanOrEqual(modules);
    expect(box.width % modules).toBe(0);
    expect(box.height).toBe(box.width);
    expect(await qr.evaluate((el: HTMLCanvasElement) => el.width)).toBe(box.width * 2);
    expect(box.x).toBeGreaterThanOrEqual(block.x);
    expect(box.x + box.width).toBeLessThanOrEqual(block.x + block.width);
    expect((await caption.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);
    await expect(fallback).toBeHidden();
    await qr.screenshot({ path: info.outputPath("u4-dense-qr-dpr1.png") });

    await page.setViewportSize({ width: 240, height: 844 });
    await expect(qr).toBeHidden();
    await expect(fallback).toBeVisible();
    await expect(page.locator("#shareCopy")).toBeEnabled();
    await expect(page.locator("#qrUnavailable")).toBeHidden();
    await page.setViewportSize({ width: 320, height: 844 });
    await expect(qr).toBeVisible();
    await expect(fallback).toBeHidden();
    expect((await qr.boundingBox())!.width).toBe(box.width);
  });
});
