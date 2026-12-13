import { test, expect } from "@playwright/test";
import { editorReady, openEditorPane } from "./helpers";

test("edited text is applied on Replay and Play; empty segmentation cannot share", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#text").fill("A");
  await page.locator("#btnReplay").click();
  await expect(page.locator("#unitLine")).toContainText("A");
  await page.locator("#btnPlayPause").click();
  await expect(page.locator("#btnPlayPause")).toContainText("播放");
  await page.locator("#text").fill("B");
  await page.locator("#btnPlayPause").click();
  await expect(page.locator("#unitLine")).toContainText("B");

  await page.locator("#pbMode").selectOption("per-word");
  await openEditorPane(page, "write", true);
  await page.locator("#separator").fill("|");
  await page.locator("#separator").dispatchEvent("change");
  await page.locator("#text").fill("|");
  await page.locator("#btnReplay").click();
  await expect(page.locator("#statusLine")).not.toHaveText("");
  // The last good show keeps running; nothing broken is shared.
  await expect(page.locator("#unitLine")).toContainText("B");
  await page.locator("#btnShare").click();
  await expect(page.locator("#shareSheet")).toBeHidden();
  await expect(page.locator("#statusLine")).not.toHaveText("");
});

test("failed loads stop partial playback and retry unchanged controls", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await page.locator("#btnPlayPause").click();
  await page.evaluate(async () => {
    const modulePath = "/src/engine/engine.ts";
    const { CityLightEngineImpl } = await import(modulePath);
    const original = CityLightEngineImpl.prototype.load;
    let fail = true;
    CityLightEngineImpl.prototype.load = async function (config: unknown) {
      await original.call(this, config);
      if (fail) { fail = false; throw new Error("injected load failure"); }
    };
  });
  await page.locator("#text").fill("B");
  await page.locator("#btnReplay").click();
  await expect(page.locator("#statusLine")).toContainText("injected load failure");
  await expect(page.locator("#unitLine")).not.toContainText("B");
  await page.locator("#btnReplay").click();
  await expect(page.locator("#statusLine")).toHaveText("");
  await expect(page.locator("#unitLine")).toContainText("B");
});

test("non-loop completion stops at 100 percent", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page);
  await openEditorPane(page, "motion");
  await page.locator("#loop").uncheck();
  await openEditorPane(page, "write");
  await page.locator("#text").fill("A");
  await openEditorPane(page, "motion");
  await page.locator("#speed").selectOption("2");
  await page.locator("#btnReplay").click();
  await expect(page.locator("#seek")).toHaveValue("1000", { timeout: 15000 });
  await expect(page.locator("#btnPlayPause")).toContainText("播放");
  const clock = (await page.locator("#clock").textContent())!;
  const [now, total] = clock.split("/").map((s) => s.trim());
  expect(now).toBe(total);
});

test("renderer rebuilds both cached layers after destroy with the same city", async ({ page }) => {
  await page.goto("/?classic");
  const stats = await page.evaluate(async () => {
    const rendererPath = "/src/engine/renderer/renderer.ts";
    const cityPath = "/src/engine/city/city.ts";
    const { CanvasRenderer, computeFrame } = await import(rendererPath);
    const { CityGenerator } = await import(cityPath);
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const renderer = new CanvasRenderer(canvas);
    const city = new CityGenerator().generate(42);
    const frame = computeFrame(city, { placements: [], fallback: "none", reason: "", usedCols: 0, usedRows: 0 }, 1);
    renderer.renderFrame(city, frame);
    renderer.destroy();
    renderer.destroy();
    renderer.renderFrame(city, frame);
    renderer.renderFrame(city, frame);
    const result = { ...renderer.stats };
    renderer.destroy();
    return result;
  });
  expect(stats).toMatchObject({ staticBuilds: 2, structureBuilds: 2, framesDrawn: 3 });
});
