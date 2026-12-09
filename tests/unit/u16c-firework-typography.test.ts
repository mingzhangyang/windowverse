import { beforeAll, describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { FIREWORK_SPARK_BUDGET, FIREWORK_SHELL_DELAY_MS, fireworkAt, fireworkBuildMs, type FireworkPlan, type FireworkTiming } from "../../src/engine/renderer/fireworks";
import { CanvasRenderer, type FrameResult } from "../../src/engine/renderer/renderer";
import { setCanvasFactory } from "../../src/engine/renderer/canvasFactory";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";

beforeAll(() => setCanvasFactory((w, h) => createCanvas(w, h)));
const standard = { enterMs: 900, holdMs: 1400, exitMs: 700 };
const timings = [standard, { enterMs: 1, holdMs: 1, exitMs: 1 }, { enterMs: 200, holdMs: 200, exitMs: 200 }];
const ink = [.051, .12, .25, .5, .75, 1];
function fixture(n: number, count = 12, extra = 0): FireworkPlan {
  return { pitchX: 8, pitchY: 8, key: 42, pageText: "CELEBRATION",
    bounds: { minX: 30, maxX: 620, minY: 250, maxY: 440 },
    shells: Array.from({ length: n }, (_, i) => ({ launchX: 90 + i * 150, burstX: 90 + i * 150,
      burstY: 350 - i * 16, radius: 30, delayMs: 0, extra,
      dots: Array.from({ length: count }, (_, j) => ({ x: 60 + i * 150 + j % 14 * 8,
        y: 360 - i * 16 - Math.floor(j / 14) * 8, b: ink[j % ink.length]! })) })) };
}
const targetSparks = (p: FireworkPlan, t: number, timing: FireworkTiming = standard) =>
  fireworkAt(p, t, timing).sparks.filter(s => s.r === 1);
function shellTiming(n: number, timing: FireworkTiming) {
  const build = fireworkBuildMs(timing);
  const delay = n > 1 ? Math.min(FIREWORK_SHELL_DELAY_MS, (build - Math.min(800, build * .5)) / (n - 1)) : 0;
  return { build, delay, shell: build - delay * (n - 1) };
}

describe("U16c · firework typography", () => {
  it.each(timings)("keeps grayscale formation continuous, even in short shell phases (%j)", timing => {
    for (const n of [1, 2, 3, 4]) {
      const p = fixture(n), { delay, shell } = shellTiming(n, timing), eps = shell * 1e-7;
      for (let i = 0; i < n; i++) {
        for (const at of [i * delay + shell * .5, i * delay + shell]) {
          const left = targetSparks(p, at - eps, timing), right = targetSparks(p, at + eps, timing);
          for (let j = i * 12; j < (i + 1) * 12; j++) {
            const a = left[j]!, b = right[j]!;
            expect(Math.hypot((a.x - b.x) / p.pitchX, (a.y - b.y) / p.pitchY)).toBeLessThan(.001);
            expect(Math.abs(a.a - b.a)).toBeLessThan(.00001);
          }
        }
      }
      const launch = shell * .3;
      const rocket = fireworkAt(p, launch - eps, timing).rockets[0]!;
      expect(Math.hypot(rocket.x - p.shells[0]!.burstX, rocket.y - p.shells[0]!.burstY)).toBeLessThan(.001);
    }
  });

  it("locks every target on its lattice, preserves gray ink and keeps the farewell monotonic", () => {
    const p = fixture(4), dots = p.shells.flatMap(s => s.dots), { build } = shellTiming(4, standard);
    const exit = standard.enterMs + standard.holdMs;
    for (let t = build + .001; t <= exit; t += 17) {
      const sparks = targetSparks(p, t);
      expect(sparks).toHaveLength(dots.length);
      sparks.forEach((s, i) => {
        expect([s.x, s.y]).toEqual([dots[i]!.x, dots[i]!.y]);
        expect(s.a / dots[i]!.b).toBeGreaterThanOrEqual(.9 - 1e-10);
        expect(s.a).toBeLessThanOrEqual(dots[i]!.b + 1e-10);
      });
    }
    let prev = targetSparks(p, exit);
    for (let j = 1; j < 100; j++) {
      const now = targetSparks(p, exit + standard.exitMs * j / 100);
      now.forEach((s, i) => {
        expect(s.a).toBeLessThanOrEqual(prev[i]!.a + 1e-12);
        if (j <= 40) expect([s.x, s.y]).toEqual([dots[i]!.x, dots[i]!.y]);
      });
      prev = now;
    }
  });

  it("grows willow trails from zero along the same earlier two-axis path", () => {
    const p = fixture(1), start = standard.enterMs + standard.holdMs + .4 * standard.exitMs;
    const span = .6 * standard.exitMs;
    const initial = fireworkAt(p, start + span * 1e-7, standard).sparks.filter(s => s.r === .6);
    expect(initial.length).toBeGreaterThan(0);
    expect(Math.max(...initial.map(s => s.a))).toBeLessThan(1e-8);
    const t = start + .5 * span, sparks = fireworkAt(p, t, standard).sparks;
    for (const [i, back] of [.05, .1].entries()) {
      const earlier = targetSparks(p, t - span * back)[0]!;
      expect(sparks[i + 1]!.x).toBeCloseTo(earlier.x, 9);
      expect(sparks[i + 1]!.y).toBeCloseTo(earlier.y, 9);
    }
  });

  it("lets decoration recede before full formation without changing target count or the particle cap", () => {
    const p = fixture(1, 30, 120), { shell } = shellTiming(1, standard);
    const f = fireworkAt(p, shell * (.3 + .7 * .75), standard);
    const decorative = f.sparks.filter(s => s.r === .75);
    expect(decorative.length).toBeGreaterThan(0);
    expect(Math.max(...decorative.map(s => s.a))).toBeLessThanOrEqual(.0625 + 1e-10);
    for (const timing of timings) {
      const dense = fixture(4, 140, 3), total = timing.enterMs + timing.holdMs + timing.exitMs;
      for (let j = 0; j < 201; j++) {
        const t = total * j / 200, frame = fireworkAt(dense, t, timing, { speed: 4 });
        expect(frame.sparks.length + frame.rockets.length).toBeLessThanOrEqual(FIREWORK_SPARK_BUDGET);
        expect([...frame.sparks, ...frame.rockets, ...frame.flashes].every(s =>
          [s.x, s.y, s.a, s.r].every(Number.isFinite) && s.a >= 0 && s.a <= 1)).toBe(true);
        if (j % 20 === 0) {
          fireworkAt(dense, Math.max(0, t - 123), timing, { speed: 4 });
          expect(fireworkAt(dense, t, timing, { speed: 4 })).toEqual(frame);
        }
      }
    }
  });

  it("keeps paginated, foreground and reduced-motion words stationary and flash-free", () => {
    const p = fixture(1), second = fixture(2);
    const total = standard.enterMs + standard.holdMs + standard.exitMs;
    const controls: [FireworkPlan, number, FireworkPlan["shells"][number]["dots"], boolean][] = [
      [p, 1200, p.shells.flatMap(s => s.dots), true],
      [{ ...p, foreground: true }, 1200, p.shells.flatMap(s => s.dots), false],
      [{ ...p, pages: [p, second] }, total * .25, p.shells.flatMap(s => s.dots), false],
      [{ ...p, pages: [p, second] }, total * .75, second.shells.flatMap(s => s.dots), false],
    ];
    for (const [q, time, dots, reducedMotion] of controls) {
      const frame = fireworkAt(q, time, standard, { reducedMotion });
      expect(frame.rockets).toEqual([]); expect(frame.flashes).toEqual([]);
      expect(frame.sparks).toEqual(dots.map(d => ({ x: d.x, y: d.y, a: d.b, r: 1 })));
    }
  });

  it("keeps real spark bodies registered in the sky and mirrored water across quality levels", () => {
    type Firework = NonNullable<FrameResult["firework"]>;
    const canvas = createCanvas(640, 800), renderer = new CanvasRenderer(canvas as never);
    const geom: SceneGeom = { scaleX: 1, scaleY: 1, horizon: 500, offsetX: 0, compact: false, framing: 1,
      winGeom: new Map(), buildingRects: new Map(), haze: new Map() };
    const painter = renderer as unknown as { drawFireworkSparks(ctx: unknown, fw: Firework, g: SceneGeom,
      quality: 0 | 1 | 2, bloom: number, mirror: boolean, squash: number): void };
    const p = fixture(2), ctx = canvas.getContext("2d");
    try {
      for (const q of [0, 1, 2] as const) for (const mirror of [false, true]) {
        const draw = (t: number) => {
          ctx.clearRect(0, 0, 640, 800);
          const fw = { ...fireworkAt(p, t, standard), color: "#ffe9b0" };
          painter.drawFireworkSparks(ctx, fw, geom, q, .8, mirror, .55);
          return ctx.getImageData(0, 0, 640, 800).data;
        };
        const a = draw(1850);
        for (const d of p.shells.flatMap(s => s.dots).filter(d => d.b === 1)) {
          const y = Math.floor(500 + d.y * (mirror ? .55 : -1));
          expect(a[(y * 640 + Math.floor(d.x)) * 4 + 3]!).toBeGreaterThan(mirror ? 90 : 180);
        }
        draw(700);
        const b = draw(1850);
        expect(b.every((v, i) => v === a[i])).toBe(true);
      }
    } finally { renderer.destroy(); }
  });
});
