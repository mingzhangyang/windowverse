// U19c · The light-first WebGL2 renderer draws the stage where the browser
// has WebGL2; Canvas 2D stays the fallback. Headless Chromium rasterises
// WebGL in software, which `auto` declines (failIfMajorPerformanceCaveat),
// so this spec forces the GPU path with ?renderer=webgl. Software WebGL
// is slow (≈ 0.7 s a frame on CI runners), so the GPU tests do not wait for
// playback status (editorReady waits for the unit line, which playback
// fills every 30 frames). They wait for the loaded stage instead, then
// pause the show so later steps are not starved.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

async function hasWebGl2(page: Page): Promise<boolean> {
  return page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
}

/** The editor has loaded the show and the GPU draws it; playback paused. */
async function gpuStageReady(page: Page): Promise<void> {
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/, { timeout: 30_000 });
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "webgl2", { timeout: 30_000 });
  const play = page.locator("#btnPlayPause");
  if ((await play.getAttribute("data-playing")) === "true") await play.click();
  await expect(play).toHaveAttribute("data-playing", "false", { timeout: 15_000 });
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
  await page.goto("/?classic&renderer=webgl");
  test.skip(!(await hasWebGl2(page)), "no WebGL2 in this browser");
  await gpuStageReady(page);
  const stage = page.locator("#stage");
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
  await page.goto("/?classic&renderer=2d");
  await editorReady(page);
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "canvas2d");
  expect(await stageMean(page)).toBeGreaterThan(4);
});

test("frame export renders through the GPU path too", async ({ page }) => {
  // Headless browsers draw WebGL2 on SwiftShader (CPU): a ×2 export alone
  // takes many seconds there, so 30 s left no margin (it already waits up
  // to 60 s for the download below).
  test.setTimeout(90_000);
  await page.goto("/?classic&renderer=webgl");
  test.skip(!(await hasWebGl2(page)), "no WebGL2 in this browser");
  await gpuStageReady(page);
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

test("a ×2 export on a GPU with a small texture limit keeps every upload within it (PR review)", async ({ page }) => {
  // Leave room for stage setup and UI work before the 90 s download wait.
  test.setTimeout(120_000);
  const LIMIT = 1536;
  // Report a small MAX_TEXTURE_SIZE and record the size of every image
  // upload. The padded near shore of a ×2 export is wider than the limit.
  await page.addInitScript((limit: number) => {
    const proto = (window as any).WebGL2RenderingContext?.prototype;
    if (!proto) return;
    const getParameter = proto.getParameter, texImage2D = proto.texImage2D;
    (window as any).__uploads = [] as [number, number][];
    proto.getParameter = function (this: WebGL2RenderingContext, p: number) {
      const v = getParameter.call(this, p);
      return p === this.MAX_TEXTURE_SIZE ? Math.min(v, limit) : v;
    };
    proto.texImage2D = function (this: WebGL2RenderingContext, ...a: any[]) {
      const src = a.length === 6 ? a[5] : null;
      if (src && typeof src.width === "number") (window as any).__uploads.push([src.width, src.height]);
      return texImage2D.apply(this, a);
    };
  }, LIMIT);
  const off: string[] = [];
  page.on("console", (m) => { if (m.text().includes("WebGL2 renderer off")) off.push(m.text()); });
  await page.goto("/?classic&renderer=webgl");
  test.skip(!(await hasWebGl2(page)), "no WebGL2 in this browser");
  await gpuStageReady(page);
  const stageWidth = await page.locator("#stage").evaluate((c: HTMLCanvasElement) => c.width);
  expect(Math.ceil(stageWidth * 2 * 1.16)).toBeGreaterThan(LIMIT);
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeVisible();
  await page.locator("#exportScale").selectOption("2");
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), page.locator("#shareFrame").click()]);
  expect(await download.path()).toBeTruthy();
  const uploads = await page.evaluate(() => (window as any).__uploads as [number, number][]);
  expect(uploads.length).toBeGreaterThan(0);
  for (const [w, h] of uploads) {
    expect(w).toBeLessThanOrEqual(LIMIT);
    expect(h).toBeLessThanOrEqual(LIMIT);
  }
  expect(off).toEqual([]);
  await expect(page.locator("#stage")).toHaveAttribute("data-renderer", "webgl2");
});
