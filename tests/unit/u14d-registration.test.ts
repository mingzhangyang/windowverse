import { describe, expect, it } from "vitest";
import { CanvasRenderer } from "../../src/engine/renderer/renderer";
import { THEMES } from "../../src/engine/themes/themes";
import { paintReflectionSlices, reflectionBands, waterMotion } from "../../src/engine/renderer/water";

describe("U14d registered reflection transport", () => {
  it("uses the architecture's exact band shifts for pane bodies, glows and glints on both sides of every seam", () => {
    const W = 960, H = 720, x = 400, w = 10, h = 8, seed = 6;
    const structure = { width: W, height: H }, sprite = {};
    for (const theme of THEMES) for (const quality of [0, 1] as const) for (const time of [0, 1800, 4400]) {
      const horizon = H * (1 - theme.water.band), squash = theme.water.squash;
      const motion = waterMotion(theme, (seed % 7) * .9, H, horizon, time);
      const bands = reflectionBands(motion, squash, quality);
      for (let i = 1; i < bands.length; i++) {
        const edge = horizon + bands[i]!.start;
        const y = edge - 1;
        const g = { x, y: horizon - (y - horizon) / squash - h, w, h, fade: 1 };
        let active: [number, number] | null = null, pending: [number, number] = [0, 0], dx = 0;
        const stack: { active: [number, number] | null; dx: number }[] = [];
        const architecture: { top: number; bottom: number; dx: number }[] = [];
        const lights: { top: number; bottom: number; center: number; kind: string }[] = [];
        const ctx = {
          globalAlpha: 1, fillStyle: "", save() { stack.push({ active, dx }); },
          restore() { const state = stack.pop()!; active = state.active; dx = state.dx; },
          beginPath() {}, rect(_x: number, top: number, _w: number, height: number) { pending = [top, top + height]; },
          clip() { active = pending; }, translate(x: number) { dx += x; }, scale() {},
          drawImage(image: object, left: number, _top: number, width?: number) {
            if (active && image === structure) architecture.push({ top: active[0], bottom: active[1], dx });
            if (active && image === sprite) lights.push({ top: active[0], bottom: active[1], center: left + width! / 2, kind: "glow" });
          },
          fillRect(left: number, _top: number, width: number) {
            if (active) lights.push({ top: active[0], bottom: active[1], center: left + width / 2, kind: "rect" });
          }, createLinearGradient() { return { addColorStop() {} }; },
        };
        const renderer = { canvas: { width: W, height: H }, structureCache: structure, reflectionFadeCache: null,
          applyLayer() {}, glowFor() { return sprite; }, blitStructure: (CanvasRenderer.prototype as any).blitStructure };
        const frame = { lit: new Map([["b:0:0", { isText: true, color: "#ffffff", brightness: 1 }]]) };
        const geom = { horizon, winGeom: new Map([["b:0:0", g]]) };
        (CanvasRenderer.prototype as any).drawReflection.call(renderer, ctx, { seed }, frame, geom, theme,
          quality, .8, {}, time, { kind: "none" });
        expect(stack).toHaveLength(0);
        expect(architecture).toHaveLength(bands.length);
        for (const j of [i - 1, i]) {
          const row = architecture[j]!;
          const inStrip = lights.filter(v => v.top <= row.top + 1e-8 && v.bottom >= row.bottom - 1e-8);
          expect(inStrip.some(v => v.kind === "glow")).toBe(true);
          expect(inStrip.some(v => v.kind === "rect")).toBe(true);
          for (const light of inStrip) expect(light.center).toBeCloseTo(x + w / 2 + row.dx, 8);
        }
      }
    }
  });
  it("paints a contained primitive once and uses the undistorted fallback without clipping", () => {
    const ctx = { save() { throw new Error("unexpected clip"); }, restore() {}, beginPath() {}, rect() {}, clip() {} };
    const calls: number[] = [];
    const bands = [{ start: 0, end: 20, dx: -3, alpha: .3 }, { start: 20, end: 40, dx: 8, alpha: .2 }];
    paintReflectionSlices(ctx, bands, 100, 200, 110, 4, dx => calls.push(dx));
    paintReflectionSlices(ctx, bands, 100, 200, 120, 4, dx => calls.push(dx));
    paintReflectionSlices(ctx, [], 100, 200, 118, 4, dx => calls.push(dx));
    expect(calls).toEqual([-3, 8, 0]);
  });
});
