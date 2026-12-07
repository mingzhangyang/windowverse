import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import { CanvasRenderer, type FrameResult } from "../../src/engine/renderer/renderer";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import { CAMERA_MODES, type Bounds, type CameraTransform } from "../../src/engine/renderer/camera";
import type { FireworkPlan } from "../../src/engine/renderer/fireworks";
import { getTheme } from "../../src/engine/themes/themes";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h) as never));
type Firework = NonNullable<FrameResult["firework"]>;
type Lens = { sx: number; sy: number; ox: number; horizon: number };
type Point = { x: number; y: number };
type PaintContext = { fillRect(x: number, y: number, w: number, h: number): void;
  getTransform(): { a: number; b: number; c: number; d: number; e: number; f: number } };
type Painter = { geom: SceneGeom; drawFireworkSparks(ctx: PaintContext, fw: Firework, geom: SceneGeom,
  quality: 0 | 1 | 2, bloom: number, mirror: boolean, squash?: number, strength?: number, timeMs?: number): void };

// Independent U14a-2 contract: do not read the renderer's scale/offset or call fwPoint.
function lens(city: { worldWidth: number; worldHeight: number }, W: number, H: number, water: number): Lens {
  const k = 1 - .18 * Math.max(0, Math.min(1, (1.24 - W / H) / (1.24 - 9 / 16)));
  return { sx: W / city.worldWidth * k, sy: H * .74 / city.worldHeight * k,
    ox: W * (1 - k) / 2, horizon: H * (1 - water) };
}
function project(p: Point, l: Lens, mirror = false, squash = 1, t = 0): Point {
  const x = l.ox + p.x * l.sx;
  return { x: mirror ? x + Math.sin(t / 620 + x * .045) * 1.2 : x,
    y: l.horizon + p.y * l.sy * (mirror ? squash : -1) };
}
function boundsFor(b: Bounds, l: Lens): Bounds {
  return { minX: l.ox + b.minX * l.sx, maxX: l.ox + b.maxX * l.sx,
    minY: l.horizon - b.maxY * l.sy, maxY: l.horizon - b.minY * l.sy };
}
function assertBounds(actual: Bounds | null, expected: Bounds) {
  expect(actual).not.toBeNull();
  for (const key of ["minX", "maxX", "minY", "maxY"] as const) expect(actual![key]).toBeCloseTo(expected[key], 7);
}
function cameraPoint(p: Point, cam: CameraTransform, W: number, H: number, l: Lens): Point {
  // Display and water have the same calibrated .6 parallax factor.
  const s = 1 + (cam.zoom - 1) * .6;
  return { x: W / 2 + (p.x - W / 2) * s + cam.panX * W * .6,
    y: l.horizon + (p.y - l.horizon) * s + cam.panY * H * .6 };
}
function expectedCenters(fw: Firework, l: Lens, mirror: boolean, squash: number, t: number): Point[] {
  const result: Point[] = [];
  for (const [particles, rocket] of [[fw.rockets, true], [fw.sparks, false]] as const) {
    for (const sp of particles) {
      if (sp.a <= .01 || (mirror && sp.y < 0)) continue;
      const p = project(sp, l, mirror, squash, t);
      result.push(p); if (rocket || sp.r >= 1) result.push(p); // hot white core
    }
  }
  return result;
}
// Trace the actual native canvas fill calls, forwarding them unchanged. Record
// screen centers after the real canvas transform, not just the helper's values.
function trace(ctx: PaintContext, centers: Point[]): PaintContext {
  return new Proxy(ctx, {
    get(target, key) {
      if (key === "fillRect") return (x: number, y: number, w: number, h: number) => {
        const m = target.getTransform(), cx = x + w / 2, cy = y + h / 2;
        centers.push({ x: m.a * cx + m.c * cy + m.e, y: m.b * cx + m.d * cy + m.f });
        target.fillRect(x, y, w, h);
      };
      const v = Reflect.get(target, key, target);
      return typeof v === "function" ? v.bind(target) : v;
    },
    set(target, key, value) { return Reflect.set(target, key, value, target); },
  });
}
function assertCenters(actual: Point[], expected: Point[]) {
  expect(actual.length).toBe(expected.length);
  let maxError = 0;
  for (let i = 0; i < expected.length; i++) {
    maxError = Math.max(maxError, Math.abs(actual[i]!.x - expected[i]!.x), Math.abs(actual[i]!.y - expected[i]!.y));
  }
  // Canvas backends may store the matrix as float32.
  expect(maxError).toBeLessThan(.002);
}
function planBounds(plan: FireworkPlan): Bounds[] {
  return [plan.bounds, ...(plan.pages ?? []).flatMap(planBounds)];
}

// A frozen Latin word from the U13a fixture, independent of installed fonts.
const masks: Record<string, string> = {
  A: "0000000000000000018003c003c003400660066007e00ff00c300c3000000000",
  B: "000000000000000007e007f00630066007e007f00630063007f007e000000000",
  C: "000000000000000003e007f006000e000c000c000e00060007f003e000000000",
  E: "000000000000000007e007e00600060007e007c00600060007e007e000000000",
  I: "0000000000000000018001800180018001800180018001800180018000000000",
  L: "00000000000000000600060006000600060006000600060007e007e000000000",
  N: "00000000000000000e300e300f300f300db00db00cf00cf00c700c7000000000",
  O: "000000000000000007e00ff00c300c301c301c300c300c300fe007e000000000",
  R: "000000000000000007e007f006300660067007e006c006600670063000000000",
  T: "00000000000000000ff00ff00180018001800180018001800180018000000000",
};
const word = "CELEBRATION";
const ratios = [["16:9", 640, 360], ["1:1", 480, 480], ["4:5", 384, 480], ["9:16", 270, 480]] as const;

describe("U14a-2 Latin firework projection", () => {
  it.each(ratios)("projects actual sparks, rockets, reflection and recipient extent at %s", async (aspectRatio, W, H) => {
    const c = createCanvas(W, H), engine = new CityLightEngineImpl(c as never);
    const base = createDefaultShowConfig(), theme = getTheme("midnight-gold");
    const glyphSnapshots = [...new Set(word)].map(char => ({ char, size: 16, width: 16, height: 16,
      fontId: "u13a-fixed-mask", glyphVersion: base.glyphVersion,
      data: Array.from({ length: 256 }, (_, i) => (parseInt(masks[char]!.slice(Math.floor(i / 16) * 4, Math.floor(i / 16) * 4 + 4), 16) >> (15 - i % 16)) & 1) }));
    try {
      await engine.load({ ...base, seed: 42, aspectRatio, scenes: [{ text: word }], glyphSnapshots,
        weather: { kind: "clear", intensity: 0 }, camera: { mode: "fixed" },
        playback: { ...base.playback, mode: "per-char", latinUnits: "word", lowMotion: false,
          enter: "fade-in", hold: "static", exit: "fade", enterMs: 900, holdMs: 2200, exitMs: 700, loop: false } });
      expect(engine.units).toHaveLength(1);
      expect(engine.units[0]!.kind).toBe("firework");
      const plan = engine.units[0]!.firework!, city = engine.city!, l = lens(city, W, H, theme.water.band);
      const r = (engine as unknown as { renderer: CanvasRenderer }).renderer;
      const painter = r as unknown as Painter;
      const bs = planBounds(plan).map(b => boundsFor(b, l));
      const extent = engine.textExtent()!;
      expect(extent.left).toBeCloseTo(Math.max(0, Math.min(...bs.map(b => b.minX)) / W), 8);
      expect(extent.right).toBeCloseTo(Math.min(1, Math.max(...bs.map(b => b.maxX)) / W), 8);
      expect(extent.top).toBeCloseTo(Math.max(0, Math.min(...bs.map(b => b.minY)) / H), 8);
      expect(extent.bottom).toBeCloseTo(Math.min(1, Math.max(...bs.map(b => b.maxY)) / H), 8);
      const seg = engine.schedule!.segments[0]!;
      const times = [seg.startMs + seg.enterMs * .1, seg.startMs + seg.enterMs + seg.holdMs * .75];
      const original = painter.drawFireworkSparks;
      let passes: { mirror: boolean; actual: Point[]; expected: Point[] }[] = [];
      painter.drawFireworkSparks = function(ctx, fw, geom, quality, bloom, mirror, squash = 1, strength = 1, t = 0) {
        const actual: Point[] = [];
        original.call(this, trace(ctx, actual), fw, geom, quality, bloom, mirror, squash, strength, t);
        const expected = expectedCenters(fw, l, mirror, mirror ? theme.water.squash : 1, mirror ? t : 0);
        passes.push({ mirror, actual, expected });
      };
      let formed = 0;
      for (const quality of [0, 1, 2] as const) for (const mode of CAMERA_MODES) for (const t of times) {
        passes = []; engine.config!.camera.mode = mode; engine.quality.level = quality; engine.renderAt(t);
        const frame = engine.lastFrame!, fw = frame.firework!;
        expect(fw).toBeDefined();
        if (!fw.sparks.length && !fw.rockets.length) continue;
        const b = boundsFor(fw.bounds, l);
        assertBounds(r.fireworkScreenBounds(frame), b);
        assertBounds(r.textBounds(frame), b);
        const cam = r.lastCameraClamp!.effective;
        const lo = cameraPoint({ x: b.minX, y: b.minY }, cam, W, H, l);
        const hi = cameraPoint({ x: b.maxX, y: b.maxY }, cam, W, H, l);
        expect(lo.x).toBeGreaterThanOrEqual(-1e-6); expect(lo.y).toBeGreaterThanOrEqual(-1e-6);
        expect(hi.x).toBeLessThanOrEqual(W + 1e-6); expect(hi.y).toBeLessThanOrEqual(H + 1e-6);
        expect(passes.filter(p => !p.mirror)).toHaveLength(1);
        expect(passes.filter(p => p.mirror)).toHaveLength(quality < 2 ? 1 : 0);
        for (const pass of passes) assertCenters(pass.actual, pass.expected.map(p => cameraPoint(p, cam, W, H, l)));
        if (t === times[1] && fw.sparks.length) formed++;
      }
      expect(formed).toBe(CAMERA_MODES.length * 3);
      painter.drawFireworkSparks = original;
      // Isolate a rocket and spark on a transparent native canvas. A real
      // Latin plan may choose flash-free foreground/pagination; this probe
      // keeps rocket and mirror pixel coverage mandatory at every ratio.
      const fw: Firework = { ...engine.lastFrame!.firework!, color: "#ff0000", pitchY: city.worldHeight * .05,
        rockets: [{ x: city.worldWidth * .25, y: city.worldHeight * .06, a: 1, r: 1.25 }],
        sparks: [{ x: city.worldWidth * .65, y: city.worldHeight * .06, a: 1, r: 1 }], flashes: [] };
      for (const mirror of [false, true]) {
        const probe = createCanvas(W, H), ctx = probe.getContext("2d");
        const squash = theme.water.squash, t = 350;
        original.call(painter, ctx as unknown as PaintContext, fw, painter.geom, 1, 0, mirror, squash, 1, t);
        for (const sp of [...fw.rockets, ...fw.sparks]) {
          const p = project(sp, l, mirror, squash, t);
          const alpha = (x: number, y: number) => ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3]!;
          expect(alpha(p.x, p.y)).toBeGreaterThan(0);
          if (l.ox > 0) expect(alpha(p.x - l.ox, p.y)).toBe(0);
        }
      }
    } finally { engine.destroy(); }
  }, 30000);
});
