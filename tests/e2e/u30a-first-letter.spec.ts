import { test, expect } from "@playwright/test";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { readBackend } from "./u30a-baseline";
import { decodeSharedShow } from "../../src/sharing/letter";
import { blankLetter, sealLetter } from "./composer";

const sample = "我想你了";

// Keep the share fragment and typed text out of failure traces.
test.use({ trace: "off" });

test.describe("U30a · first letter", () => {
  for (const aspect of ["16:9", "9:16"]) for (const manual of [false, true]) {
    const portrait = aspect === "9:16";
    test(`${aspect} · ${manual ? "Golden Quay" : "untouched layout"}`, async ({ page, browser }) => {
      test.setTimeout(60_000);
      const input = await blankLetter(page);
      // Playwright's fill step would put the entire message in the HTML report.
      await input.focus();
      await input.evaluate((field: HTMLTextAreaElement, value) => {
        field.setRangeText(value);
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      }, sample);
      await page.locator("#lightCity").click();
      // Portrait requires opening this tab even when leaving the city alone.
      if (portrait || manual) await page.locator("#cityTab").click();
      if (portrait) await page.locator("#frameChoice").selectOption(aspect);
      if (manual) {
        await page.locator("#cityPage summary").click();
        await page.locator("#layoutChoice").selectOption(GOLD_LAYOUT);
      }
      const { url, encoded } = await sealLetter(page);
      const { config, letter, performance } = await decodeSharedShow(encoded);
      if (!letter || !performance) throw Error("Expected a directed letter");
      expect(letter.mood).toBe("longing");
      expect(letter.paragraphs.length === 1 && letter.paragraphs[0]!.text === sample).toBe(true);
      const show = {
        aspect: config.aspectRatio, theme: config.theme, layout: config.city.layout,
        textFit: config.city.textFit ?? null, track: config.camera.track ?? null,
        mode: config.playback.mode, bodyStartMs: performance.shots[0]!.startMs,
      };
      expect(show).toEqual({
        aspect, theme: "midnight-gold", layout: manual ? GOLD_LAYOUT : "skyline",
        textFit: manual ? "1" : null, track: manual ? "2" : null,
        mode: manual && portrait ? "scroll" : "whole", bodyStartMs: manual ? 10000 : 2400,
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
        await test.info().attach("u30a-first-letter.json", {
          body: JSON.stringify(row, null, 2), contentType: "application/json",
        });
        expect(row.backend).toMatch(/^(world|webgl2|canvas2d)$/);
        if (!manual) {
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
