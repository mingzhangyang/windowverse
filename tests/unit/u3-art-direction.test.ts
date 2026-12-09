import { describe, it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { getCanvasFactory, setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { ART_DIRECTION, planDistantSkyline } from "../../src/engine/themes/artDirection";
import { THEMES } from "../../src/engine/themes/themes";
import { sampleConfig, sampleStillTime, themeSampleChoice } from "../../src/app/creativeSamples";

function fingerprint(bytes: Uint8ClampedArray): number {
  let h = 2166136261;
  for (const byte of bytes) h = Math.imul(h ^ byte, 16777619);
  return h >>> 0;
}

describe("U3 cinematic art direction", () => {
  it("uses seven distinct, bounded, aspect-relative and seeded two-tier skylines", () => {
    expect(Object.keys(ART_DIRECTION).sort()).toEqual(THEMES.map(t => t.id).sort());
    expect(new Set(THEMES.map(t => JSON.stringify(ART_DIRECTION[t.id]))).size).toBe(7);
    for (const theme of THEMES) {
      const art = ART_DIRECTION[theme.id];
      for (const aspect of [9 / 16, 4 / 5, 1, 16 / 9, 4, 1000]) {
        const plan = planDistantSkyline(42, aspect, art);
        expect(plan).toEqual(planDistantSkyline(42, aspect, art));
        expect(plan).not.toEqual(planDistantSkyline(43, aspect, art));
        expect(plan.length).toBeGreaterThanOrEqual(10);
        expect(plan.length).toBeLessThanOrEqual(76);
        expect(new Set(plan.map(b => b.tier)).size).toBe(2);
        for (const b of plan) {
          expect(Number.isFinite(b.x) && Number.isFinite(b.width) && Number.isFinite(b.height)).toBe(true);
          expect(b.x).toBeGreaterThanOrEqual(-0.019);
          expect(b.x + b.width).toBeLessThanOrEqual(1.019);
          expect(b.width).toBeGreaterThan(0);
          expect(b.height).toBeGreaterThan(0);
          expect(b.height).toBeLessThanOrEqual(0.30);
          expect(b.lamps).toBeLessThanOrEqual(2);
          if (theme.silhouette) expect(b.lamps).toBe(0);
        }
      }
    }
    const art = ART_DIRECTION["midnight-gold"];
    expect(planDistantSkyline(42, 384 / 216, art)).toEqual(planDistantSkyline(42, 1280 / 720, art));
    for (const seed of [-0.5, -1e30, Number.MAX_VALUE, -Number.MAX_VALUE]) {
      expect(planDistantSkyline(seed, 16 / 9, art).every(b => b.width > 0 && b.height > 0 && Number.isFinite(b.x))).toBe(true);
    }
  });

  it("renders all seven themes at landscape and portrait sizes, with stable pixels on seek and cached layers", async () => {
    const previous = getCanvasFactory();
    setCanvasFactory((w, h) => createCanvas(w, h));
    try {
      for (const theme of THEMES) {
        for (const [width, height, aspectRatio] of [[384, 216, "16:9"], [216, 384, "9:16"]] as const) {
          const canvas = createCanvas(width, height);
          const engine = new CityLightEngineImpl(canvas);
          try {
            const cfg = { ...sampleConfig(themeSampleChoice(theme.id)), aspectRatio };
            await engine.load(cfg);
            const time = sampleStillTime(cfg);
            for (const quality of [0, 1, 2] as const) {
              engine.quality.level = quality;
              engine.renderAt(time);
              expect(engine.lastFrame?.textCount, theme.id).toBeGreaterThan(0);
              const ctx = canvas.getContext("2d");
              const before = fingerprint(ctx.getImageData(0, 0, width, height).data);
              const stats = engine.rendererStats!;
              engine.renderAt(time + 130);
              engine.renderAt(time);
              expect(fingerprint(ctx.getImageData(0, 0, width, height).data), theme.id + " " + aspectRatio).toBe(before);
              expect(engine.rendererStats!.staticBuilds).toBe(stats.staticBuilds);
              expect(engine.rendererStats!.structureBuilds).toBe(stats.structureBuilds);
            }
            expect(engine.stats.cityGenerations).toBe(1);
          } finally { engine.destroy(); }
        }
      }
    } finally { setCanvasFactory(previous); }
  }, 60_000);
});
