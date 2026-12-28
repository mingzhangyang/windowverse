import { test, expect, type Page } from "@playwright/test";

// The editor landing scales the stage up by a CSS transform to cover the
// window. Its backing store must follow the displayed size, not the
// untransformed box, or the city looks soft (1.11× stretch on 16:10
// desktops, 3.85× on a portrait phone while it drew the 16:9 frame there).

interface Landing { scale: number; shownW: number; backingW: number; backingH: number; viewW: number; viewH: number }

function landing(page: Page): Promise<Landing> {
  return page.evaluate(() => {
    const c = document.getElementById("stage") as HTMLCanvasElement;
    const m = /scale\(([\d.]+)\)/.exec(c.style.transform);
    return { scale: m ? Number(m[1]) : 1, shownW: c.getBoundingClientRect().width,
      backingW: c.width, backingH: c.height, viewW: innerWidth, viewH: innerHeight };
  });
}

async function openLanding(page: Page, url = "/"): Promise<Landing> {
  await page.goto(url);
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/);
  await expect(page.locator("#letterText")).toHaveValue("");
  return landing(page);
}

for (const dpr of [1, 2, 3]) {
  test.describe(`landing at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });

    test("a 16:10 desktop landing is drawn at the display's density", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const l = await openLanding(page);
      expect(l.scale).toBeGreaterThan(1.1);
      expect(l.backingW / (l.shownW * dpr)).toBeGreaterThan(0.99);
    });

    test("a portrait phone landing has its own frame, at full density", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 763 });
      const l = await openLanding(page);
      // 6:13: as tall as the longest phones, so little of it is cut away.
      expect(l.backingW / l.backingH).toBeCloseTo(6 / 13, 2);
      expect(l.backingW / (l.shownW * dpr)).toBeGreaterThan(0.99);
      expect(l.backingW * l.backingH).toBeLessThanOrEqual(l.viewW * l.viewH * dpr * dpr * 1.5 * 1.01);
    });

    test("a portrait phone landing is sharper but stays within budget", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const l = await openLanding(page, "/?blueprints=0");
      expect(l.scale).toBeGreaterThan(3);
      expect(l.backingW / (l.shownW * dpr)).toBeGreaterThan(0.6);
      expect(l.backingW * l.backingH).toBeLessThanOrEqual(l.viewW * l.viewH * dpr * dpr * 1.5 * 1.01);
      // Typing shows the whole frame again, at its ordinary size.
      await page.locator("#letterText").fill("晚安");
      await expect.poll(async () => (await landing(page)).scale).toBe(1);
      const e = await landing(page);
      expect(Math.abs(e.backingW - Math.round(e.shownW * dpr))).toBeLessThanOrEqual(1);
    });
  });
}

// Use a real WebGL2 context (including SwiftShader in CI), not the visible
// 2D stage size alone: the old grow-only shared buffer survived the resize.
test("a WebGL landing releases its shared drawing buffer on first input", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const proto = window.WebGL2RenderingContext?.prototype;
    if (!proto) return;
    const draw = proto.drawArrays;
    proto.drawArrays = function (this: WebGL2RenderingContext, mode: number, first: number, count: number) {
      (window as Window & { __landingGl?: WebGL2RenderingContext }).__landingGl = this;
      draw.call(this, mode, first, count);
    };
  });
  await page.goto("/?blueprints=0&renderer=webgl");
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL2 in this browser");
  const stage = page.locator("#stage");
  await expect(page.locator("#loadingOverlay")).toHaveClass(/\bhidden\b/, { timeout: 30_000 });
  await expect(stage).toHaveAttribute("data-renderer", "webgl2", { timeout: 30_000 });
  const buffer = () => page.evaluate(() => {
    const gl = (window as Window & { __landingGl?: WebGL2RenderingContext }).__landingGl;
    return { w: gl?.drawingBufferWidth ?? 0, h: gl?.drawingBufferHeight ?? 0 };
  });
  const l = await landing(page);
  expect(l.scale).toBeGreaterThan(3);
  await expect.poll(buffer, { timeout: 30_000 }).toEqual({ w: l.backingW, h: l.backingH });

  await page.locator("#letterText").fill("晚安");
  await expect.poll(async () => (await landing(page)).scale, { timeout: 30_000 }).toBe(1);
  const e = await landing(page);
  expect(e.backingW * e.backingH * 2).toBeLessThan(l.backingW * l.backingH);
  await expect.poll(buffer, { timeout: 30_000 }).toEqual({ w: e.backingW, h: e.backingH });
  await expect(stage).toHaveAttribute("data-renderer", "webgl2");
  // The final pass still copies the correct bottom-left region onto the stage.
  const mean = await stage.evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
    return sum / (data.length / 4) / 3;
  });
  expect(mean).toBeGreaterThan(4);
});
