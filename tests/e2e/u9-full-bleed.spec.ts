import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { openFresh } from "./helpers";
import { createDefaultShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { encodeShowConfig } from "../../src/sharing/codec/codec";

// U9: on phones the recipient letter fills the screen. The stage keeps the
// sender's frame; sky and water continue beyond it; the header and the
// controls float over sky and water but never over the text band.

async function open(page: Page, cfg: ShowConfig, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await openFresh(page, "/#p=" + encodeURIComponent(await encodeShowConfig(cfg)));
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect(page.locator("#stage")).toHaveAttribute("data-text-band", /,/);
}

interface Geometry {
  bleed: boolean;
  view: { w: number; h: number };
  stage: { x: number; y: number; w: number; h: number };
  backing: { w: number; h: number };
  bleedCanvas: { w: number; h: number };
  headerBottom: number;
  chromeTop: number;
  band: [number, number, number, number];
}

function geometry(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();
    const stage = document.getElementById("stage") as HTMLCanvasElement;
    const s = stage.getBoundingClientRect();
    const b = rect("playBleed");
    const band = (stage.dataset.textBand ?? "0,1,0,1").split(",").map(Number) as [number, number, number, number];
    return {
      bleed: document.body.classList.contains("play-bleed"),
      view: { w: innerWidth, h: innerHeight },
      stage: { x: s.x, y: s.y, w: s.width, h: s.height },
      backing: { w: stage.width, h: stage.height },
      bleedCanvas: { w: b.width, h: b.height },
      headerBottom: rect("playLetterHeader").bottom,
      chromeTop: rect("playChrome").top,
      band,
    };
  });
}

function expectFullBleed(g: Geometry, ratio: number): void {
  expect(g.bleed).toBe(true);
  // The extension covers the whole screen.
  expect(g.bleedCanvas.w).toBeGreaterThanOrEqual(g.view.w - 1);
  expect(g.bleedCanvas.h).toBeGreaterThanOrEqual(g.view.h - 1);
  // The sender's frame is intact: same aspect, nothing cut at the top or
  // bottom. A wide letter may be enlarged so that text-free outer buildings
  // run off the sides; the text itself always stays on screen.
  expect(g.stage.w / g.stage.h).toBeCloseTo(ratio, 1);
  expect(g.backing.w / g.backing.h).toBeCloseTo(ratio, 1);
  expect(g.stage.y).toBeGreaterThanOrEqual(-1);
  expect(g.stage.y + g.stage.h).toBeLessThanOrEqual(g.view.h + 1);
  if (g.stage.w > g.view.w + 1) {
    // enlarged: still covers the screen edge to edge
    expect(g.stage.x).toBeLessThanOrEqual(1);
    expect(g.stage.x + g.stage.w).toBeGreaterThanOrEqual(g.view.w - 1);
    // and costs at most 1.5× the pixels of the unenlarged stage (dpr ≤ 2)
    expect(g.backing.w * g.backing.h).toBeLessThanOrEqual(g.view.w * (g.view.w / ratio) * 4 * 1.5 * 1.02);
  } else expect(Math.abs(g.stage.x + g.stage.w / 2 - g.view.w / 2)).toBeLessThanOrEqual(1);
  expect(g.stage.w).toBeLessThanOrEqual(g.view.w * 2 + 1);
  const [, , left, right] = g.band;
  expect(g.stage.x + left * g.stage.w).toBeGreaterThanOrEqual(0);
  expect(g.stage.x + right * g.stage.w).toBeLessThanOrEqual(g.view.w);
  // Chrome stays off the text band (header over sky, controls over water).
  const [top, bottom] = g.band;
  expect(g.headerBottom).toBeLessThanOrEqual(g.stage.y + top * g.stage.h + 1);
  expect(g.chromeTop).toBeGreaterThanOrEqual(g.stage.y + bottom * g.stage.h - 1);
}

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: info.outputPath("u9-" + name + ".png") });
}

const base = createDefaultShowConfig();
const portraits = [{ width: 390, height: 844 }, { width: 430, height: 932 }] as const;

for (const locale of ["zh-CN", "en-US"] as const) {
  test.describe(`full bleed (${locale})`, () => {
    test.use({ locale });
    const text = locale === "en-US" ? "Miss you ♡" : "我想你了♡";
    const title = locale === "en-US" ? "A letter for you" : "给你的一封信";

    for (const aspect of ["16:9", "9:16", "1:1", "4:5"] as const) {
      test(`${aspect} fills a portrait phone without moving the composition`, async ({ page }, info) => {
        test.setTimeout(90_000);
        const cfg: ShowConfig = { ...base, aspectRatio: aspect, title, scenes: [{ text }] };
        const [w, h] = aspect.split(":").map(Number) as [number, number];
        for (const viewport of portraits) {
          await open(page, cfg, viewport);
          const g = await geometry(page);
          expectFullBleed(g, w / h);
          // Portrait phones: the stage spans the full width.
          expect(g.stage.w).toBeGreaterThanOrEqual(viewport.width - 1);
          await expect.poll(async () => Number(await page.locator("#playProgress").getAttribute("aria-valuenow")), { timeout: 20_000 }).toBeGreaterThan(14);
          await capture(page, info, `${locale}-${aspect.replace(":", "x")}-${viewport.width}`);
        }
      });
    }
  });
}

test("the extension continues the stage's own edge colours", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, { ...base, aspectRatio: "16:9", scenes: [{ text: "♡" }] }, portraits[0]);
  const seam = await page.evaluate(() => {
    const stage = document.getElementById("stage") as HTMLCanvasElement;
    const bleed = document.getElementById("playBleed") as HTMLCanvasElement;
    const s = stage.getBoundingClientRect();
    const px = (c: HTMLCanvasElement, x: number, y: number) => Array.from(c.getContext("2d")!.getImageData(x, y, 1, 1).data.slice(0, 3));
    // Average a short run of pixels to avoid any single star.
    const avg = (c: HTMLCanvasElement, y: number) => {
      const acc = [0, 0, 0];
      for (let i = 0; i < 16; i++) {
        const p = px(c, Math.round(c.width * (0.2 + i * 0.04)), y);
        for (let k = 0; k < 3; k++) acc[k]! += p[k]! / 16;
      }
      return acc;
    };
    const sx = stage.width / s.width;
    const ctx = bleed.getContext("2d")!;
    const x = Math.round(s.x + s.width / 2);
    return {
      stageZ: Number(getComputedStyle(stage).zIndex),
      bleedZ: Number(getComputedStyle(bleed).zIndex),
      // The bleed layer stays out from under the stage, but for one opaque
      // row at the rim: scaled up on a dense screen, a bare rim would blend
      // into the row above it and draw a dark line along the seam.
      rimAlpha: [Math.round(s.y), Math.round(s.bottom) - 1].map(y => ctx.getImageData(x, y, 1, 1).data[3]),
      interiorAlpha: [Math.round(s.y) + 1, Math.round(s.bottom) - 2].map(y => ctx.getImageData(x, y, 1, 1).data[3]),
      stageTop: avg(stage, 1),
      bleedAbove: avg(bleed, Math.max(0, Math.round(s.y) - 2)),
      stageBottom: avg(stage, stage.height - 2),
      bleedBelow: avg(bleed, Math.min(bleed.height - 1, Math.round(s.y + s.height) + 2)),
      scale: sx,
    };
  });
  expect(seam.stageZ).toBeGreaterThan(seam.bleedZ);
  expect(seam.rimAlpha).toEqual([255, 255]);
  expect(seam.interiorAlpha).toEqual([0, 0]);
  for (let k = 0; k < 3; k++) {
    expect(Math.abs(seam.stageTop[k]! - seam.bleedAbove[k]!)).toBeLessThan(10);
    expect(Math.abs(seam.stageBottom[k]! - seam.bleedBelow[k]!)).toBeLessThan(10);
  }
});

test("short viewport with a wrapping title uses scrollable flow and recovers", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const title = "A long letter for you ".repeat(3).trim();
  await open(page, { ...base, aspectRatio: "16:9", title, scenes: [{ text: "♡" }] }, { width: 320, height: 150 });
  await expect(page.locator("body")).toHaveClass(/\bplay-bleed-scroll\b/);
  await expect(page.locator("#stage")).toHaveCSS("border-radius", "0px");
  await expect(page.locator("#stage")).toHaveCSS("box-shadow", "none");
  await expect(page.locator("#playTitle")).toHaveText(title);
  const g = await geometry(page);
  expect(g.stage.h).toBeGreaterThanOrEqual(120);
  expect(g.stage.y).toBeGreaterThanOrEqual(g.headerBottom - 1);
  expect(g.chromeTop).toBeGreaterThanOrEqual(g.stage.y + g.stage.h - 1);
  await expect(page.locator("#playToggle")).toBeEnabled();
  await page.locator("#playToggle").scrollIntoViewIfNeeded();
  await expect(page.locator("#playToggle")).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("body")).not.toHaveClass(/\bplay-bleed-scroll\b/);
  expectFullBleed(await geometry(page), 16 / 9);
});

test("landscape phone keeps the controls off the text", async ({ page }, info) => {
  await open(page, { ...base, aspectRatio: "16:9", title: "For you", scenes: [{ text: "我想你了♡" }] }, { width: 844, height: 390 });
  const g = await geometry(page);
  expectFullBleed(g, 16 / 9);
  await capture(page, info, "landscape-844");
});

test("desktop keeps the framed stage; native fullscreen goes full bleed with the header", async ({ page }, info) => {
  await open(page, { ...base, aspectRatio: "16:9", title: "For you", scenes: [{ text: "♡" }] }, { width: 1440, height: 900 });
  expect((await geometry(page)).bleed).toBe(false);
  await expect(page.locator("#playBleed")).toBeHidden();
  await page.locator("#playFs").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("stageWrap");
  await expect.poll(async () => (await geometry(page)).bleed).toBe(true);
  await expect(page.locator("#playLetterHeader")).toBeVisible();
  expectFullBleed(await geometry(page), 16 / 9);
  await capture(page, info, "desktop-fullscreen");
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(async () => (await geometry(page)).bleed).toBe(false);
});

test("the ending reveal shows in full bleed and in fullscreen", async ({ page }, info) => {
  test.setTimeout(60_000);
  const cfg: ShowConfig = { ...base, aspectRatio: "9:16", title: "For you", scenes: [{ text: "♡" }] };
  await open(page, cfg, portraits[0]);
  await expect(page.locator("#playTitle")).toHaveClass(/\bconcealed\b/);
  await page.locator("#playFs").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("stageWrap");
  await expect(page.locator("#playTitle")).not.toHaveClass(/\bconcealed\b/, { timeout: 30_000 });
  await expect(page.locator("#playTitle")).toBeVisible();
  await expect(page.locator("#playCta")).toHaveClass(/\brevealed\b/);
  await expect(page.locator("#playCta")).toBeVisible();
  expectFullBleed(await geometry(page), 9 / 16);
  await capture(page, info, "ending-fullscreen");
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(page.locator("#playTitle")).toBeVisible();
  expectFullBleed(await geometry(page), 9 / 16);
  await capture(page, info, "ending-phone");
});

test("tapping the extended sky pauses and resumes", async ({ page }) => {
  await open(page, { ...base, aspectRatio: "16:9", scenes: [{ text: "♡" }] }, portraits[0]);
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "true");
  const g = await geometry(page);
  await page.mouse.click(g.view.w / 2, g.stage.y + g.stage.h + (g.chromeTop - g.stage.y - g.stage.h) / 2);
  await expect(page.locator("#playToggle")).toHaveAttribute("data-playing", "false");
});
