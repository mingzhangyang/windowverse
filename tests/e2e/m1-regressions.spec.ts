import { test, expect } from "@playwright/test";
import type { ShowConfig } from "../../src/engine/config/showConfig";
import { decodeLink, editorReady, editorShareLink, openFresh, openEditorPane } from "./helpers";

test("canvas glyph source renders arbitrary Latin glyphs; only the bundled font is registered", async ({ page }) => {
  await page.goto("/?classic");
  await editorReady(page); // the app registers the faces while it boots
  const result = await page.evaluate(async () => {
    const path = "/src/engine/glyph/glyph.ts";
    const { detectFont, CanvasGlyphSource, EmbeddedGlyphSource } = await import(path);
    const status = await detectFont();
    const source = new CanvasGlyphSource();
    const matrices = [..."HELO"].map((c) => JSON.stringify(source.rasterize(c, 16)));
    return {
      status: status.status,
      faceCount: document.fonts.size,
      families: [...new Set([...document.fonts].map((f) => f.family.replace(/"/g, "")))],
      distinct: new Set(matrices).size,
      allEmbeddedA: matrices.every((m) => m === JSON.stringify(new EmbeddedGlyphSource().rasterize("A", 16))),
    };
  });
  // The bundled glyph font's unicode-range slices (bundledFont.ts), nothing else.
  expect(result.faceCount).toBe(101);
  expect(result.families).toEqual(["SkyLetter Sans"]);
  expect(result.status).toBe("loaded");
  expect(result.distinct).toBe(4);
  expect(result.allEmbeddedA).toBe(false);
});

test("replay and city edits keep shared scenes and paused resize repaints", async ({ page }) => {
  await page.goto("/?classic");
  const shared = await page.evaluate(async () => {
    const configPath = "/src/engine/config/showConfig.ts";
    const codecPath = "/src/sharing/codec/codec.ts";
    const { createDefaultShowConfig } = await import(configPath);
    const { encodeShowConfig } = await import(codecPath);
    const c: ShowConfig = createDefaultShowConfig();
    c.title = "Canonical title";
    c.scenes = [{ text: "HE", durationMs: 2000, enter: "fade-in" }, { text: "LO", durationMs: 3000, hold: "static", exit: "morph" }];
    c.playback.mode = "whole";
    c.city.layout = "continuous-group";
    return encodeShowConfig(c);
  });
  await openFresh(page, "/#c=" + encodeURIComponent(shared));
  await editorReady(page);
  await expect(page.locator("#metaLine")).toContainText("连续楼群");

  await page.locator("#btnReplay").click();
  await openEditorPane(page, "scene", true);
  await page.locator("#layout").selectOption("twin-towers");
  await expect(page.locator("#metaLine")).toContainText("双子塔");

  await page.locator("#btnPlayPause").click();
  await expect(page.locator("#btnPlayPause")).toContainText("播放");
  const before = await page.locator("#unitLine").textContent();
  const clock = await page.locator("#clock").textContent();
  const oldWidth = await page.locator("#stage").evaluate((c: HTMLCanvasElement) => c.width);
  await page.setViewportSize({ width: 640, height: 800 });
  await expect.poll(() => page.locator("#stage").evaluate((c: HTMLCanvasElement) => c.width)).not.toBe(oldWidth);
  await expect.poll(() => page.locator("#stage").evaluate((c: HTMLCanvasElement) => {
    const { width, height } = c;
    return c.getContext("2d")!.getImageData(Math.floor(width / 2), Math.floor(height / 2), 1, 1).data[3];
  })).toBe(255);
  await expect(page.locator("#unitLine")).toHaveText(before!);
  await expect(page.locator("#clock")).toHaveText(clock!);

  // ≤760px collapses the panel into the mobile sheet; share from desktop width.
  await page.setViewportSize({ width: 1280, height: 720 });
  const decoded = await decodeLink(await editorShareLink(page));
  expect(decoded.scenes).toEqual([{ text: "HE", durationMs: 2000, enter: "fade-in" }, { text: "LO", durationMs: 3000, hold: "static", exit: "morph" }]);
  expect(decoded.playback.mode).toBe("whole");
  expect(decoded.title).toBe("Canonical title");
  expect(decoded.city.layout).toBe("twin-towers");
});
