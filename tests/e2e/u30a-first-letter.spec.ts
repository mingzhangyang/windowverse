import { test, expect } from "@playwright/test";
import { WATERFRONT_LAYOUT } from "../../src/engine/city/city";
import { readBackend } from "./u30a-baseline";
import { decodeSharedShow } from "../../src/sharing/letter";
import { enterSample, sealLetter } from "./composer";

const sample = "我想你了";

// Keep the share fragment and typed text out of failure traces.
test.use({ trace: "off" });

test.describe("U30a · first letter", () => {
  for (const aspect of ["16:9", "9:16"]) for (const choice of ["untouched layout", "Golden Quay", "U30b"]) {
    const portrait = aspect === "9:16";
    const manual = choice === "Golden Quay";
    const gold = manual || choice === "U30b";
    test(`${aspect} · ${choice}`, async ({ page, browser }) => {
      test.setTimeout(60_000);
      // The first two start in the skyline, as every new letter did before U30b.
      await enterSample(page, sample, choice === "U30b" ? "/" : "/?blueprints=0");
      // Portrait requires opening this tab even when leaving the city alone.
      if (portrait || manual) await page.locator("#cityTab").click();
      if (portrait) await page.locator("#frameChoice").selectOption(aspect);
      if (manual) {
        await page.locator("#cityPage summary").click();
        await page.locator("#layoutChoice").selectOption(WATERFRONT_LAYOUT);
      }
      const { url, encoded } = await sealLetter(page);
      expect(new URL(url).search).toBe("");
      const { config, letter, performance } = await decodeSharedShow(encoded);
      if (!letter || !performance) throw Error("Expected a directed letter");
      expect(letter.mood).toBe("longing");
      if (gold) expect(config.camera.mode).toBe("auto");
      expect(letter.paragraphs.length === 1 && letter.paragraphs[0]!.text === sample).toBe(true);
      const show = {
        aspect: config.aspectRatio, theme: config.theme, layout: config.city.layout,
        textFit: config.city.textFit ?? null, track: config.camera.track ?? null,
        mode: config.playback.mode, bodyStartMs: performance.shots[0]!.startMs,
      };
      expect(show).toEqual({
        aspect, theme: "midnight-gold", layout: gold ? WATERFRONT_LAYOUT : "skyline",
        textFit: gold ? "1" : null, track: gold ? "2" : null,
        mode: gold && portrait ? "scroll" : "whole", bodyStartMs: gold ? 10000 : 2400,
      });

      const context = await browser.newContext({
        viewport: portrait ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      });
      try {
        const recipient = await context.newPage();
        // Avoid printing the sealed URL in a Playwright navigation step.
        await recipient.evaluate(link => location.replace(link), url);
        await recipient.locator("#openSilent").click();
        const toggle = recipient.locator("#playToggle");
        await expect(toggle).toHaveAttribute("data-playing", "true", { timeout: 30_000 });
        await toggle.click();
        const seek = recipient.locator("#playSeek");
        await seek.press("Home");
        await recipient.locator("#playSkip").click();
        await expect(recipient.locator("#stageWrap")).toHaveAttribute("data-chapter", "lightingUp");
        await expect(seek).toHaveValue(String(Math.round(1000 * show.bodyStartMs / performance.durationMs)));

        const actual = await readBackend(recipient);
        const row = { ...show, ...actual, world: show.layout === "skyline" ? "layout-not-selected" : actual.world };
        await test.info().attach(choice === "U30b" ? "u30b-first-letter.json" : "u30a-first-letter.json", {
          body: JSON.stringify(row, null, 2), contentType: "application/json",
        });
        expect(row.backend).toMatch(/^(world|webgl2|canvas2d)$/);
        if (!gold) {
          expect(row.backend).not.toBe("world");
          expect([null, "no-webgl2"]).toContain(actual.world);
        } else if (row.backend !== "world") {
          expect(["software-rasterizer", "no-webgl2"]).toContain(row.world);
        }
        if (row.backend === "canvas2d") {
          expect(["software-rasterizer", "no-webgl2", "no-float-targets"]).toContain(row.gl);
        }
      } finally {
        await context.close();
      }
    });
  }
});
