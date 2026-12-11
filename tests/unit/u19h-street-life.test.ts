import { describe, expect, it } from "vitest";
import { mulberry32 } from "../../src/engine/city/city";
import { blurRow, carLight, planStreetLamps, writeLampRow, type LampPlan } from "../../src/engine/renderer/gl/glLife";

const plan = (over: Partial<LampPlan> = {}): LampPlan => ({
  W: 1600, H: 900, horizon: 700, ext: 128, spacing: 900 * 0.024,
  colours: [[1, 0.5, 0.2], [1, 1, 1]], energy: 5, quiet: [500, 1100], ...over,
});

describe("street lamps (U19h)", () => {
  it("are deterministic for a seed", () => {
    const a = planStreetLamps(mulberry32("seed|street"), plan());
    const b = planStreetLamps(mulberry32("seed|street"), plan());
    expect(a).toEqual(b);
  });

  it("form runs with dark gaps, but never a gap under the message towers", () => {
    const lamps = planStreetLamps(mulberry32("seed|street"), plan()).filter((l) => l.y === 700 - 900 * 0.0068).sort((p, q) => p.x - q.x);
    const gaps: [number, number][] = [];
    for (let i = 1; i < lamps.length; i++) if (lamps[i]!.x - lamps[i - 1]!.x > 1600 * 0.025) gaps.push([lamps[i - 1]!.x, lamps[i]!.x]);
    expect(gaps.length).toBeGreaterThan(0);
    for (const [a, b] of gaps) expect(b <= 500 || a >= 1100).toBe(true);
  });

  it("keeps both rows continuous across wide and narrow quiet intervals over many seeds", () => {
    const seeds = ["2", "3|u19b-street|midnight-gold", ...Array.from({ length: 128 }, (_, i) => String(i))];
    for (const quiet of [[500, 1100], [760, 840], [0, 80], [1520, 1600]] as [number, number][]) {
      const o = plan({ quiet });
      for (const seed of seeds) {
        const lamps = planStreetLamps(mulberry32(seed), o);
        for (const [y, maxStep] of [[o.horizon - o.H * 0.0068, o.spacing * 1.25], [o.horizon - o.H * 0.0105, o.spacing * 1.7 * 1.2]] as const) {
          const xs = lamps.filter((l) => l.y === y).map((l) => l.x);
          expect(xs.some((x) => x < quiet[0])).toBe(true);
          expect(xs.some((x) => x > quiet[1])).toBe(true);
          expect(xs.some((x) => x > quiet[0] && x < quiet[1])).toBe(true);
          for (let i = 1; i < xs.length; i++) {
            const a = xs[i - 1]!, b = xs[i]!;
            if (a < quiet[1] && b > quiet[0]) expect(b - a).toBeLessThanOrEqual(maxStep + 1e-9);
          }
        }
      }
    }
  });

  it("clips plaza lamps to the shared front/back run even at its edge", () => {
    const o = plan({ ext: 0, quiet: null });
    const r = 0.12, run = o.W * (0.1 + 0.25 * r), gap = o.W * (0.025 + 0.06 * r);
    const lamps = planStreetLamps(() => r, o);
    for (let start = 0; start < o.W; start += run + gap) {
      expect(lamps.some((l) => l.x >= start + run && l.x < start + run + gap)).toBe(false);
    }
  });

  it("are quieter under the message towers, and the back row is dimmer and higher", () => {
    const lamps = planStreetLamps(mulberry32("seed|street"), plan());
    const yF = 700 - 900 * 0.0068, yB = 700 - 900 * 0.0105;
    const lum = (l: (typeof lamps)[number]) => 0.2126 * l.rgb[0] + 0.7152 * l.rgb[1] + 0.0722 * l.rgb[2];
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const front = lamps.filter((l) => l.y === yF), back = lamps.filter((l) => l.y === yB);
    expect(front.length + back.length).toBe(lamps.length);
    expect(back.length).toBeGreaterThan(0);
    expect(mean(back.map(lum))).toBeLessThan(0.6 * mean(front.map(lum)));
    const under = front.filter((l) => l.x > 500 && l.x < 1100), open = front.filter((l) => l.x < 500 || l.x > 1100);
    expect(mean(under.map(lum))).toBeLessThan(0.7 * mean(open.map(lum)));
  });
});

describe("lamp pool blur (U19h)", () => {
  it("spreads a lamp along the row and keeps its energy", () => {
    const W = 200, row = new Float32Array(W * 4);
    row[100 * 4] = 10;
    blurRow(row, W, 6);
    let sum = 0;
    for (let x = 0; x < W; x++) sum += row[x * 4]!;
    expect(sum).toBeCloseTo(10, 3);
    expect(row[100 * 4]!).toBeLessThan(1);
    expect(row[110 * 4]!).toBeGreaterThan(0);
  });
});

describe("car light (U19h)", () => {
  it("streaks behind the direction of travel", () => {
    const [head, trail] = carLight(100, 50, 2, 1);
    expect(head![0]).toBe(100);
    expect(trail![0]).toBeLessThan(100);
    expect(trail![2]).toBeGreaterThan(head![2]);
    expect(carLight(100, 50, 2, -1)[1]![0]).toBeGreaterThan(100);
  });
});

// Use the same packed Float32 layout and row writer as GlScene.updateLights.
describe("water glitter row (U19h)", () => {
  it("keeps car trails at both Float32 rounding directions and excludes flat pools and non-street lights", () => {
    const W = 240, stride = 24, x = W / 2;
    for (const H of [480, 720, 768, 900, 1080, 2160]) {
      const dot = Math.max(0.9, H * 0.0021);
      for (const disp of [{ s: 0.5, tx: 5 }, { s: 1, tx: 0 }, { s: 1.07, tx: -3 }]) {
        for (const dir of [1, -1] as const) {
          const [head, trail] = carLight(x, 50, dot, dir);
          const d = new Float32Array(5 * stride);
          const put = (i: number, cx: number, rx: number, ry: number, k: number, street = 1, beam = 0) => {
            d.set([cx, 50, rx, ry, k, k, k, beam, street], i * stride + 4);
          };
          put(0, head![0], head![2], head![3], head![4]);
          put(1, trail![0], trail![2], trail![3], trail![4]);
          put(2, x, H * 0.012, H * 0.0018, 100); // promenade pool
          put(3, x, dot, dot, 100, 0); // lighthouse flash
          put(4, x, dot, dot, 100, 1, 1); // beam
          const row = new Float32Array(W * 4), headOnly = new Float32Array(W * 4), pair = new Float32Array(W * 4);
          writeLampRow(headOnly, d, 1, stride, dot, disp);
          writeLampRow(pair, d, 2, stride, dot, disp);
          writeLampRow(row, d, 5, stride, dot, disp);
          expect(row).toEqual(pair);
          const sum = (a: Float32Array) => a.reduce((acc, v) => acc + v, 0);
          expect(sum(pair)).toBeGreaterThan(sum(headOnly));
          const cx = Math.floor(x + (trail![0] - x) * disp.s + disp.tx);
          expect(pair[cx * 4]!).toBeGreaterThan(headOnly[cx * 4]!);
        }
      }
    }
  });
});
