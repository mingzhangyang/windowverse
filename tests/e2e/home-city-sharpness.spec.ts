import { test, expect, type Page } from "@playwright/test";

// The editor landing scales the stage up by a CSS transform to cover the
// window. Its backing store must follow the displayed size, not the
// untransformed box, or the city looks soft (1.11× stretch on 16:10
// desktops, 3.85× on a portrait phone).

interface Landing { scale: number; shownW: number; backingW: number; backingH: number; viewW: number; viewH: number }

function landing(page: Page): Promise<Landing> {
  return page.evaluate(() => {
    const c = document.getElementById("stage") as HTMLCanvasElement;
    const m = /scale\(([\d.]+)\)/.exec(c.style.transform);
    return { scale: m ? Number(m[1]) : 1, shownW: c.getBoundingClientRect().width,
      backingW: c.width, backingH: c.height, viewW: innerWidth, viewH: innerHeight };
  });
}

async function openLanding(page: Page): Promise<Landing> {
  await page.goto("/");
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

    test("a portrait phone landing is sharper but stays within budget", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const l = await openLanding(page);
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
