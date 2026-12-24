import { describe, expect, it } from "vitest";
import { MIN_SIDE, Pacer, scalesFor, SLOW_MS, TARGET_MS } from "../../src/engine/renderer/world/pacer";

/** Play `frames` frames on a GPU that needs `full` ms at full size. */
function play(p: Pacer, full: number, frames: number, w = 2560, h = 1440, floor = 0) {
  const scales: number[] = [];
  for (let i = 0; i < frames; i++) {
    const s = p.scale(w, h);
    scales.push(s);
    p.note(floor + (full - floor) * s * s);
  }
  return scales;
}
const changes = (s: number[]) => s.filter((v, i) => i > 0 && v !== s[i - 1]).length;

describe("U26f resolution pacer", () => {
  it("keeps full size while the GPU keeps up, and while nothing is known", () => {
    expect(new Set(play(new Pacer(), 14, 2000))).toEqual(new Set([1]));
    expect(new Set(play(new Pacer(), 0, 2000))).toEqual(new Set([1]));
    // Slower than the target but not slow: sharpness wins over the last frames.
    expect(new Set(play(new Pacer(), SLOW_MS - 1, 2000))).toEqual(new Set([1]));
  });

  it("goes straight to the step that fits, within half a second, and stays", () => {
    const s = play(new Pacer(), 40, 1200);
    const settled = s.at(-1)!;
    expect(40 * settled ** 2).toBeLessThanOrEqual(TARGET_MS);
    expect(s.findIndex((v) => v === settled)).toBeLessThanOrEqual(30);
    expect(changes(s)).toBe(1);
  });

  it("ignores a burst", () => {
    const p = new Pacer();
    play(p, 12, 60);
    play(p, 60, 6);
    expect(new Set(play(p, 12, 600))).toEqual(new Set([1]));
  });

  it("returns to full size once there is room", () => {
    const p = new Pacer();
    expect(play(p, 40, 300).at(-1)).toBeLessThan(1);
    expect(play(p, 9, 3000).at(-1)).toBe(1);
  });

  it("does not hunt between two sizes when a prediction keeps failing", () => {
    // A browser without a GPU timer reports 0 until the GPU falls behind.
    const p = new Pacer();
    const seen: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const s = p.scale(2560, 1440);
      seen.push(s);
      const real = 30 * s * s;
      p.note(real > 16.7 ? real : 0);
    }
    expect(changes(seen)).toBeLessThanOrEqual(5);
    expect(new Set(seen.slice(-10000)).size).toBe(1);
  });

  it("never draws a small stage smaller than its panes can take", () => {
    expect(scalesFor(400)).toEqual([1]);
    expect(scalesFor(MIN_SIDE)).toEqual([1]);
    expect(scalesFor(720).at(-1)! * 720).toBeCloseTo(MIN_SIDE);
    expect(scalesFor(2160)).toEqual([1, 0.8, 0.64, 0.5]);
    const p = new Pacer();
    expect(new Set(play(p, 90, 600, 960, 540))).toEqual(new Set([1]));
    expect(p.lowest).toBe(true);
  });

  it("starts lower on a constrained device and can climb from there", () => {
    const p = new Pacer(1);
    expect(p.scale(1080, 1920)).toBe(0.8);
    expect(play(p, 9, 600, 1080, 1920).at(-1)).toBe(1);
  });
});
