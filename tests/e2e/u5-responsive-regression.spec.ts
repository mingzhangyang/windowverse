import { test, expect } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

for (const locale of ["zh-CN", "en-US"]) {
  test.describe(locale, () => {
    test.use({ locale, reducedMotion: "reduce" });
    for (const viewport of [{ width: 600, height: 550 }, { width: 640, height: 560 }]) {
      test(`landscape transport fits the stage at ${viewport.width}x${viewport.height}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto("/?classic");
        await editorReady(page);
        await expect(page.locator("#panelScroll")).toBeVisible();
        // U10 deliberately hides only the clock when the stage is too narrow.
        await expect(page.locator("#clock")).toHaveCSS("display", "none");
        await expect.poll(() => page.locator("#transport").evaluate(bar => {
          const stage = bar.parentElement!.getBoundingClientRect();
          const box = bar.getBoundingClientRect();
          return box.width > 0 && box.left >= stage.left - 1 && box.right <= stage.right + 1 &&
            [...bar.children].filter(child => child.id !== "clock").every(child => {
              const r = child.getBoundingClientRect();
              const isControl = child.matches("button, input");
              return r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 &&
                (!isControl || (r.width >= 44 && r.height >= 44));
            });
        })).toBe(true);
      });
    }
  });
}

for (const viewport of [{ width: 667, height: 375 }, { width: 844, height: 390 }]) {
  test(`visual-only keyboard contraction in ${viewport.width}x${viewport.height} side panel`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/?classic");
    await editorReady(page);
    await openEditorPane(page, "scene", true);
    const field = page.locator("#seed");
    await field.focus();
    await expect(field).toBeFocused();
    await expect(page.locator("body")).not.toHaveClass(/\bkeyboard-editing\b/);
    // Simulate visualViewport-only resizing; the layout viewport stays unchanged.
    await page.evaluate(() => {
      const visual = window.visualViewport!;
      Object.defineProperty(visual, "height", { configurable: true, value: 210 });
      visual.dispatchEvent(new Event("resize"));
    });
    await expect(page.locator("body")).toHaveClass(/\bkeyboard-editing\b/);
    await expect.poll(() => page.locator("#app").evaluate(el => el.getBoundingClientRect().height)).toBe(210);
    expect(await page.evaluate(() => window.innerHeight)).toBe(viewport.height);
    await expect.poll(() => field.evaluate(el => {
      const box = el.getBoundingClientRect();
      const scroll = document.getElementById("panelScroll")!.getBoundingClientRect();
      return scroll.bottom <= window.visualViewport!.height + 1 &&
        box.top >= scroll.top - 1 && box.bottom <= scroll.bottom + 1;
    })).toBe(true);
    await expect(field).toBeFocused();
    await page.evaluate(() => {
      const visual = window.visualViewport!;
      Reflect.deleteProperty(visual, "height");
      visual.dispatchEvent(new Event("resize"));
    });
    await expect(page.locator("body")).not.toHaveClass(/\bkeyboard-editing\b/);
    await expect.poll(() => page.locator("#app").evaluate(el => el.getBoundingClientRect().height)).toBe(viewport.height);
    await expect(field).toBeFocused();
  });
}

test("layout viewport keyboard crosses the Dock breakpoint and preserves editing", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "write");
  const field = page.locator("#text");
  const write = page.locator('[data-pane="write"]');
  await field.fill("A quiet city");
  await expect(write).toHaveAttribute("aria-expanded", "true");
  await expect(field).toBeFocused();
  // The height stays above 500px: only the relative contraction detects this keyboard.
  await page.setViewportSize({ width: 640, height: 560 });
  await expect(write).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).toHaveClass(/\bkeyboard-editing\b/);
  await expect.poll(() => page.locator("#app").evaluate(el => el.getBoundingClientRect().height)).toBe(560);
  await expect(field).toBeFocused();
  await page.setViewportSize({ width: 640, height: 800 });
  await expect(write).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("body")).not.toHaveClass(/\bkeyboard-editing\b/);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("A quiet city");
});
