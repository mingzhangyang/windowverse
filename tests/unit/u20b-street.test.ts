import { describe, expect, it } from "vitest";
import { cameraFromLayerTransform, fitLayerTransformToBounds, layerTransform } from "../../src/engine/renderer/camera";
import { busAt, promenade, transit, type Stroke } from "../../src/engine/renderer/gl/glStreet";

describe("U20b riverfront", () => {
  const at = (ms: number) => busAt(ms, 1280, 720, 1010);

  it("brakes before the signal, waits through red and pulls away on green", () => {
    expect([0, 1200, 2500, 4000, 5600].map(t => at(t).light)).toEqual(["green", "amber", "red", "red", "green"]);
    expect(at(3000).front).toBeLessThan(1010);
    expect(at(3000).front).toEqual(at(5600).front);
    expect(at(4000).front).toEqual(at(5600).front);
    const step = (t: number) => at(t + 100).front - at(t).front;
    expect(step(1000)).toBeGreaterThan(step(2000));
    expect(step(2000)).toBeGreaterThan(step(2900));
    expect(step(2900)).toBeGreaterThan(0);
    expect(step(5600)).toBeCloseTo(step(2900));
    expect(step(6000)).toBeGreaterThan(step(5600));
    expect(step(7100)).toBeCloseTo(step(1000));
  });

  it("wraps off screen and preserves velocity across the clock boundary", () => {
    const end = at(0).period * 1000;
    const dx = 720 * 0.047 / 1000;
    expect(at(0).front - at(end - 1).front).toBeCloseTo(dx);
    expect(at(end + 1).front - at(0).front).toBeCloseTo(dx);
    let prev = at(0).front, wraps = 0;
    for (let t = 25; t < end; t += 25) {
      const x = at(t).front;
      if (x < prev) {
        expect(prev - 41).toBeGreaterThan(1280);
        expect(x).toBeLessThan(0);
        wraps++;
      } else if (x - prev > dx * 25 + 1e-6) throw new Error("bus jumped");
      prev = x;
    }
    expect(wraps).toBe(1);
  });

  it("keeps the complete bus outside the projected viewport at the display clamp, including pan", () => {
    const W = 1280, H = 720, horizon = 560, signal = 1010;
    for (const shift of [-W / 2, 0, W / 2]) {
      const { transform } = fitLayerTransformToBounds(
        { minX: -W / 2 + shift, maxX: 1.5 * W + shift, minY: 0, maxY: H },
        { s: 1, tx: 0, ty: 0 }, W / 2, horizon, W, H, 0,
      );
      expect(transform.s).toBe(0.5);
      const viewX = W / 2 - transform.tx / transform.s;
      const project = (x: number) => W / 2 + (x - W / 2) * transform.s + transform.tx;
      const atView = (t: number) => busAt(t, W, H, signal, viewX);
      const bounds = (t: number) => {
        const strokes = transit(t, W, H, horizon, signal, viewX).slice(6);
        return [
          Math.min(...strokes.map(([x, , x2, , r]) => project(Math.min(x, x2) - r))) - 1,
          Math.max(...strokes.map(([x, , x2, , r]) => project(Math.max(x, x2) + r))) + 1,
        ];
      };
      let prev = atView(0).front, wraps = 0;
      for (let t = 25; t < atView(0).period * 1000; t += 25) {
        const x = atView(t).front;
        if (x < prev) {
          expect(bounds(t - 25)[0]).toBeGreaterThan(W);
          expect(bounds(t)[1]).toBeLessThan(0);
          wraps++;
        } else expect(x - prev).toBeLessThan(720 * 0.047 * 0.025 + 1e-6);
        prev = x;
      }
      expect(wraps).toBe(1);
      expect(atView(0).period).toBe(at(0).period);
    }
  });

  it("changes only the offscreen periodic representative when the display pans", () => {
    const W = 1280, H = 720, t = 22339, signal = 1010;
    const span = (at(0).period - 5.6 + 3 - 1.5) * H * 0.047;
    // Centre the camera's seam on the bus at the same clock time, then
    // pan across it. Both complete bus poses must be outside the viewport.
    const front = at(t).front;
    const centre = front - span / 2;
    const a = busAt(t, W, H, signal, centre - 0.01);
    const b = busAt(t, W, H, signal, centre + 0.01);
    expect(b.front - a.front).toBeCloseTo(span);
    expect(a.period).toBe(b.period);
    expect(a.light).toBe(b.light);
    const screen = (x: number, view: number) => W / 2 + (x - view) * 0.5;
    expect(screen(a.front, centre - 0.01) + 1).toBeLessThan(0);
    expect(screen(b.front - 41, centre + 0.01) - 1).toBeGreaterThan(W);
  });

  it("keeps every walker stroke continuous at both ends of the route under foreground parallax", () => {
    const W = 1280, H = 720, horizon = 560;
    const { transform } = fitLayerTransformToBounds(
      { minX: -W / 2, maxX: 1.5 * W, minY: 0, maxY: H },
      { s: 1, tx: 0, ty: 0 }, W / 2, horizon, W, H, 0,
    );
    const foreground = layerTransform(cameraFromLayerTransform(transform, 0.6, W, H), 1.15, W, H);
    expect(foreground.s).toBeCloseTo(1 / 24);
    const pad = W * 0.18 + H * 0.06, span = W + 2 * pad;
    for (const i of [0, 1, 2]) {
      const start = W * (i === 2 ? 0.83 : 0.145) + (i === 1 ? 17 * 0.91 : 0);
      const speed = H * (i === 2 ? 0.031 : 0.024);
      const first = (i === 2 ? start + pad : W + pad - start) / speed;
      for (const t of [first, first + span / speed]) {
        const ms = 4000 + t * 1000;
        const before = promenade(ms - 1, W, H, 682, 0.5);
        const after = promenade(ms + 1, W, H, 682, 0.5);
        expect(after.length).toBe(before.length);
        for (const [j, [x, , x2]] of before.entries()) {
          // The foreground transform is affine with this scale. Check both
          // its projected motion and raw scene motion (no hidden jumps).
          const dx = Math.max(Math.abs(after[j]![0] - x), Math.abs(after[j]![2] - x2));
          expect(dx).toBeLessThan(0.2);
          expect(dx * foreground.s).toBeLessThan(0.01);
        }
      }
    }
  });

  it("replays exactly after seeking and varies the walkers independently of the route", () => {
    const walk = (t: number, seed = 0.5) => promenade(t, 1280, 720, 682, seed);
    const frozen = walk(0);
    expect(walk(500)).not.toEqual(frozen);
    expect(walk(0)).toEqual(frozen);
    expect(walk(0, 0.2)).not.toEqual(frozen);
    const left = (s: Stroke[]) => Math.min(...s.map(a => a[0]));
    const right = (s: Stroke[]) => Math.max(...s.map(a => a[0]));
    expect(left(walk(4500))).toBeGreaterThan(left(walk(4000)));
    expect(right(walk(4500))).toBeLessThan(right(walk(4000)));
  });

  it("scales both banks with export resolution, including the stroke radii", () => {
    const sample = (k: number) => [
      ...transit(6100, 1280 * k, 720 * k, 560 * k, 1010 * k),
      ...promenade(6100, 1280 * k, 720 * k, 682 * k, 0.7),
    ];
    const scaled = sample(2);
    for (const [i, [x, y, x2, y2, r, rgb]] of sample(1).entries()) {
      expect(scaled[i]).toEqual([2 * x, 2 * y, 2 * x2, 2 * y2, 2 * r, rgb]);
    }
  });
});
