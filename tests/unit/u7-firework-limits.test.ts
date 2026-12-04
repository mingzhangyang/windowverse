import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, PARALLAX } from "../../src/engine/renderer/renderer";
import { layerTransform, transformBounds } from "../../src/engine/renderer/camera";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig, validateShowConfig, type ShowConfig } from "../../src/engine/config/showConfig";
import { getTheme } from "../../src/engine/themes/themes";
import { MAX_FLASH_HZ } from "../../src/engine/animation/effects";
import { fireworkAt, fireworkBuildMs, FIREWORK_SPARK_BUDGET, type FireworkPlan } from "../../src/engine/renderer/fireworks";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));

const minimum = { enterMs: 200, holdMs: 200, exitMs: 200 };
function denseConfig(length: number, size: number): ShowConfig {
  const base = createDefaultShowConfig();
  return {
    ...base, scenes: [{ text: "W".repeat(length) }], aspectRatio: "9:16",
    typography: { ...base.typography, matrixSize: size },
    playback: { ...base.playback, ...minimum, latinUnits: "word" },
    glyphSnapshots: [{ char: "W", size, fontId: "embedded", glyphVersion: base.glyphVersion,
      width: size, height: size, data: Array(size * size).fill(1) }],
  };
}
function shellPlan(n: number): FireworkPlan {
  return {
    pitchX: 3, pitchY: 3, key: 9, pageText: "example",
    bounds: { minX: 20, maxX: 440, minY: 350, maxY: 450 },
    shells: Array.from({ length: n }, (_, i) => ({
      launchX: 100 + i * 100, burstX: 100 + i * 100, burstY: 400,
      dots: [{ x: 100 + i * 100, y: 400, b: 1 }], extra: 0, radius: 10, delayMs: 0,
    })),
  };
}

describe("U7 firework boundary regressions", () => {
  for (const [length, size] of [[500, 48], [200, 16]] as const) {
    it(`bounds legal ${length}-character ${size}x${size} snapshot shows before allocating dots`, async () => {
      const cfg = denseConfig(length, size);
      expect(validateShowConfig(cfg).ok).toBe(true);
      const engine = new CityLightEngineImpl();
      await engine.load(cfg);
      const plan = engine.units[0]!.firework!;
      const pages = plan.pages ?? [plan];
      expect(pages.length).toBeGreaterThan(1);
      expect(pages.map((p) => p.pageText).join("")).toBe(cfg.scenes[0]!.text);
      const renderer = new CanvasRenderer(createCanvas(360, 640) as never);
      renderer.setScene(engine.city!, cfg.theme);
      const horizon = 640 * (1 - getTheme(cfg.theme).water.band);
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i]!;
        expect(page.pitchY).toBeGreaterThan(0);
        expect(page.shells.reduce((sum, s) => sum + s.dots.length + s.extra + 7, 0)).toBeLessThanOrEqual(FIREWORK_SPARK_BUDGET);
        const t = engine.durationMs * (i + 0.5) / pages.length;
        const { frame } = engine.frameAt(t);
        const fw = frame.firework!;
        expect(fw.bounds).toEqual(page.bounds);
        expect(fw.sparks.length).toBe(page.shells.reduce((sum, s) => sum + s.dots.length, 0));
        expect(fw.flashes).toHaveLength(0);
        const bounds = renderer.fireworkScreenBounds(frame)!;
        expect(bounds.minX).toBeGreaterThanOrEqual(-1e-6);
        expect(bounds.maxX).toBeLessThanOrEqual(360 + 1e-6);
        expect(bounds.minY).toBeGreaterThanOrEqual(-1e-6);
        expect(bounds.maxY).toBeLessThanOrEqual(horizon + 1e-6);
        if (i === 0 || i === pages.length - 1) {
          renderer.renderFrame(engine.city!, frame, { theme: cfg.theme, camera: { zoom: 1.35, panX: 0.2, panY: -0.2 } });
          const effective = renderer.lastCameraClamp!.effective;
          const transformed = transformBounds(bounds, layerTransform(effective, PARALLAX.display, 360, 640), 180, horizon);
          expect(transformed.minX).toBeGreaterThanOrEqual(-1e-6);
          expect(transformed.maxX).toBeLessThanOrEqual(360 + 1e-6);
          expect(transformed.minY).toBeGreaterThanOrEqual(-1e-6);
          expect(transformed.maxY).toBeLessThanOrEqual(640 + 1e-6);
        }
        expect(engine.frameAt(t).frame.firework).toEqual(fw);
      }
      renderer.destroy();
      engine.destroy();
    });
  }

  it("forms all three or four shells before exit even at minimum phase durations", () => {
    for (const n of [3, 4]) for (const timing of [minimum, { enterMs: 1, holdMs: 1, exitMs: 1 }]) {
      const plan = shellPlan(n);
      const fw = fireworkAt(plan, fireworkBuildMs(timing) + 0.001, timing);
      expect(fw.rockets).toHaveLength(0);
      expect(fw.sparks).toHaveLength(n);
      expect(fw.sparks.map((s) => s.x)).toEqual(plan.shells.map((s) => s.dots[0]!.x));
    }
  });

  it("keeps flash starts separated across unequal segments and repeated loops", () => {
    const plan = shellPlan(4);
    const timings = [{ enterMs: 900, holdMs: 1, exitMs: 1 }, { enterMs: 1, holdMs: 1, exitMs: 1 },
      { enterMs: 600, holdMs: 1400, exitMs: 200 }, minimum];
    for (const speed of [0.25, 0.5, 1, 1.5, 2, 3, 4]) {
      let offset = 0, last = -Infinity, count = 0;
      for (let loop = 0; loop < 3; loop++) for (const timing of timings) {
        const total = timing.enterMs + timing.holdMs + timing.exitMs;
        let active = new Set<number>();
        for (let t = 0; t < total; t++) {
          const fw = fireworkAt(plan, t, timing, { speed });
          const now = new Set(fw.flashes.map((f) => f.x));
          for (const x of now) if (!active.has(x)) {
            const start = (offset + t) / speed;
            // Allow one sample of error at the wall-clock sampling rate.
            expect(start - last).toBeGreaterThanOrEqual(1000 / MAX_FLASH_HZ - 1 / speed);
            last = start;
            count++;
          }
          active = now;
        }
        offset += total;
      }
      expect(count).toBeGreaterThan(0);
    }
  });

  it("caps the combined target, decorative, rocket and willow particles on every phase", () => {
    const plan = shellPlan(4);
    for (const shell of plan.shells) {
      shell.dots = Array.from({ length: 140 }, (_, i) => ({ x: shell.burstX + i / 10, y: 400, b: 1 }));
      shell.extra = 3;
    }
    const timing = { enterMs: 900, holdMs: 1400, exitMs: 700 };
    for (let t = 0; t < 3000; t += 10) {
      const fw = fireworkAt(plan, t, timing);
      expect(fw.sparks.length + fw.rockets.length).toBeLessThanOrEqual(FIREWORK_SPARK_BUDGET);
    }
  });
});
