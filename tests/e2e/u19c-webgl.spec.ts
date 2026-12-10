// U19c · The light-first WebGL2 renderer draws the stage where the browser
// has WebGL2; Canvas 2D stays the fallback. Headless Chromium rasterises
// WebGL in software, which `auto` declines (failIfMajorPerformanceCaveat),
// so this spec forces the GPU path with ?renderer=webgl.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

async function hasWebGl2(page: Page): Promise<boolean> {
  return page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
}

/** Mean sRGB brightness of the stage, read back from its 2D canvas. */
async function stageMean(page: Page): Promise<number> {
  return page.locator("#stage").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]! + d[i + 1]! + d[i + 2]!;
    return sum / (d.length / 4) / 3;
  });
}

test("?renderer=webgl draws the city with WebGL2, painted themes stay 2D", async ({ page }) => {
  await page.goto("/?renderer=webgl");
  test.skip(!(await hasWebGl2(page)), "no WebGL2 in this browser");
  await editorReady(page);
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-renderer", "webgl2", { timeout: 20_000 });
  // The GL frame is copied onto the 2D stage, so recording and export keep
  // reading one canvas: it holds a lit city, not a blank or black frame.
  const mean = await stageMean(page);
  expect(mean).toBeGreaterThan(4);
  expect(mean).toBeLessThan(200);

  await openEditorPane(page, "scene");
  await page.locator('#themeGrid .theme-card[data-theme="painted-night"]').click();
  await expect(stage).toHaveAttribute("data-renderer", "canvas2d", { timeout: 20_000 });
  await page.locator('#themeGrid .theme-card[data-theme="harbor-lights"]').click();
  await expect(stage).toHaveAttribute("data-renderer", "webgl2", { timeout: 20_000 });
});

test("?renderer=2d keeps Canvas 2D", async ({ page }) => {
  await page.goto("/?renderer=2d");
  await editorReady(page);
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "canvas2d");
  expect(await stageMean(page)).toBeGreaterThan(4);
});

test("frame export renders through the GPU path too", async ({ page }) => {
  await page.goto("/?renderer=webgl");
  test.skip(!(await hasWebGl2(page)), "no WebGL2 in this browser");
  await editorReady(page);
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "webgl2", { timeout: 20_000 });
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.locator("#shareFrame").click()]);
  const path = await download.path();
  expect(path).toBeTruthy();
  // Decode the exported image in the page and check it is a lit city frame.
  const bytes = Array.from(new Uint8Array(readFileSync(path!)));
  const stats = await page.evaluate(async (data: number[]) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([new Uint8Array(data)]));
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, max = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i]! + d[i + 1]! + d[i + 2]!; sum += v; if (v > max) max = v; }
    return { w: c.width, h: c.height, mean: sum / (d.length / 4) / 3, max: max / 3 };
  }, bytes);
  expect(stats.w).toBeGreaterThan(300);
  expect(stats.mean).toBeGreaterThan(4);
  expect(stats.max).toBeGreaterThan(150);
});
