import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { editorReady, openEditorPane, openFresh } from "./helpers";
import { createDefaultShowConfig, type ThemeId } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";

const panes = ["write", "scene", "motion"] as const;
const themes: ThemeId[] = ["midnight-gold", "neon-future", "moonlit-city", "winter-letter", "harbor-lights", "minimal-noir", "painted-night", "starry-night"];

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: info.outputPath("u5-" + name + ".png"), animations: "disabled" });
}
async function pauseAndSeek(page: Page): Promise<void> {
  const play = page.locator("#btnPlayPause");
  if (await play.getAttribute("data-playing") === "true") await play.click();
  await expect(play).toHaveAttribute("data-playing", "false");
  await page.locator("#seek").evaluate((el: HTMLInputElement) => {
    el.value = "400";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function noOverflow(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const panel = document.getElementById("panelScroll")!;
    const send = document.querySelector<HTMLElement>("#shareSheet .sheetCard")!;
    return {
      document: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      panel: panel.clientWidth === 0 || panel.scrollWidth <= panel.clientWidth + 1,
      send: send.clientWidth === 0 || send.scrollWidth <= send.clientWidth + 1,
    };
  })).toEqual({ document: true, panel: true, send: true });
}
async function stageClear(page: Page): Promise<void> {
  await expect.poll(async () => {
    const stage = await page.locator("#stage").boundingBox();
    const transport = await page.locator("#transport").boundingBox();
    return !!stage && !!transport && stage.width > 1 && stage.height > 1 &&
      stage.y + stage.height <= transport.y + 2;
  }).toBe(true);
}
async function readyCovers(page: Page): Promise<void> {
  for (const card of await page.locator("#themeGrid .theme-card").all()) {
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator("img").evaluate((el: HTMLImageElement) =>
      el.complete && el.naturalWidth === 384 && el.naturalHeight === 216)).toBe(true);
  }
  await page.locator("#panelScroll").evaluate(el => { el.scrollTop = 0; });
}

for (const locale of ["zh-CN", "en-US"]) {
  test.describe(locale, () => {
    test.use({ locale, reducedMotion: "reduce" });
    for (const viewport of [
      { width: 320, height: 700 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1280, height: 900 },
      { width: 667, height: 375 },
      { width: 844, height: 390 },
    ]) {
      test("geometry, panes and send " + viewport.width + "x" + viewport.height, async ({ page }, info) => {
        test.setTimeout(60_000);
        await page.setViewportSize(viewport);
        await page.goto("/?classic");
        await editorReady(page);
        await pauseAndSeek(page);
        const mobile = viewport.width < 600 || viewport.width <= 760 && viewport.height > viewport.width;
        const representative = viewport.width === 390 || viewport.width === 1280;
        if (mobile) await expect(page.locator("#panelScroll")).toBeHidden();
        else await expect(page.locator("#panelScroll")).toBeVisible();
        await noOverflow(page);
        await stageClear(page);
        if (representative && mobile) await capture(page, info, locale + "-mobile-default");
        for (const pane of panes) {
          await openEditorPane(page, pane);
          await expect(page.locator("[data-editor-pane]:visible")).toHaveCount(1);
          await noOverflow(page);
          await stageClear(page);
          if (representative && pane === "scene") await readyCovers(page);
          if (representative) await capture(page, info, locale + "-" + viewport.width + "-" + pane);
        }
        if (mobile) await page.keyboard.press("Escape");
        await page.locator("#btnShare").click();
        await expect(page.locator("#shareCopy")).toBeEnabled();
        await expect(page.locator("#shareClose")).toBeFocused();
        await expect(page.locator("#app")).toHaveAttribute("inert", "");
        await noOverflow(page);
        if (representative) await capture(page, info, locale + "-" + viewport.width + "-send");
        await page.locator("#shareClose").focus();
        await page.keyboard.press("Shift+Tab");
        expect(await page.evaluate(() => document.getElementById("shareSheet")!.contains(document.activeElement))).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.locator("#shareSheet")).toBeHidden();
        await expect(page.locator("#btnShare")).toBeFocused();
        expect(await page.locator("#shareQr").evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual([1, 1]);
      });
    }
  });
}

test("actual city frames for every existing theme", async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const base = createDefaultShowConfig();
  for (const theme of themes) {
    const cfg = { ...base, theme, title: "♡", scenes: [{ text: "♡" }],
      playback: { ...base.playback, mode: "whole" as const, lowMotion: true } };
    await openFresh(page, "/#c=" + encodeURIComponent(await encodeShowConfig(cfg)));
    await editorReady(page);
    await pauseAndSeek(page);
    await stageClear(page);
    await page.locator("#stage").screenshot({ path: info.outputPath("u5-city-" + theme + ".png"), animations: "disabled" });
  }
});

test("four aspect ratios, immersive and short editing viewport", async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?classic");
  await editorReady(page);
  await pauseAndSeek(page);
  for (const aspect of ["16:9", "9:16", "1:1", "4:5"]) {
    await openEditorPane(page, "scene");
    await page.locator('[data-aspect="' + aspect + '"]').click();
    await expect(page.locator('[data-aspect="' + aspect + '"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    const [w, h] = aspect.split(":").map(Number);
    await expect.poll(async () => {
      const box = await page.locator("#stage").boundingBox();
      return box ? Math.abs(box.width / box.height - w! / h!) : Infinity;
    }).toBeLessThan(.025);
    await stageClear(page);
  }
  await page.locator("#btnImmersive").click();
  await expect(page.locator("#panel")).toBeHidden();
  await page.locator("#btnExitImmersive").click();
  await openEditorPane(page, "write");
  await page.locator("#text").focus();
  // A resize exercises the short layout; it is not a physical soft keyboard.
  await page.setViewportSize({ width: 390, height: 360 });
  await expect(page.locator("body")).toHaveClass(/\bkeyboard-editing\b/);
  await page.locator("#text").fill("A quiet city");
  await expect(page.locator("#text")).toBeFocused();
  await page.locator("#text").scrollIntoViewIfNeeded();
  await noOverflow(page);
  await capture(page, info, "short-editing-viewport");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("body")).not.toHaveClass(/\bkeyboard-editing\b/);
  await expect(page.locator("#text")).toHaveValue("A quiet city");
});

test("recipient title, artwork and controls are separated in portrait and landscape", async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const base = createDefaultShowConfig();
  for (const [aspect, viewport] of [
    ["9:16", { width: 390, height: 844 }],
    ["16:9", { width: 844, height: 390 }],
  ] as const) {
    const cfg = { ...base, aspectRatio: aspect, title: "A letter for you — from a quiet city", scenes: [{ text: "♡" }] };
    await page.setViewportSize(viewport);
    await openFresh(page, "/#p=" + encodeURIComponent(await encodeShowConfig(cfg)));
    await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
    await expect(page.locator("#bigPlay")).toBeVisible();
    await expect(page.locator("#playTitle")).toHaveText(cfg.title);
    await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "false");
    // U9: full bleed on phones — title over the sky, controls over the
    // water, never over the band that carries text.
    await expect.poll(async () => {
      const band = await page.locator("#stage").getAttribute("data-text-band");
      const canvas = await page.locator("#stage").boundingBox();
      const header = await page.locator("#playLetterHeader").boundingBox();
      const footer = await page.locator("#playChrome").boundingBox();
      if (!band || !canvas || !header || !footer || canvas.height <= 1) return false;
      const [top, bottom] = band.split(",").map(Number) as [number, number];
      return canvas.y + top * canvas.height >= header.y + header.height - 1 &&
        canvas.y + bottom * canvas.height <= footer.y + 1;
    }).toBe(true);
    await noOverflow(page);
    await capture(page, info, "recipient-" + (aspect === "9:16" ? "portrait" : "landscape"));
  }
});

test("reduced motion covers loading, pane and send transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "motion");
  expect(await page.locator("#pane-motion").evaluate(el => getComputedStyle(el).animationDuration)).toBe("0s");
  expect(await page.locator(".loadBar span").evaluate(el => getComputedStyle(el).animationName)).toBe("none");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareCopy")).toBeEnabled();
  expect(await page.locator(".sheetCard").evaluate(el => getComputedStyle(el).animationDuration)).toBe("0s");
});
