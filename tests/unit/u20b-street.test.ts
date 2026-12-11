import { describe, expect, it } from "vitest";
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
