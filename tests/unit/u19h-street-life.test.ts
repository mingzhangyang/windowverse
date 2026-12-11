import { describe, expect, it } from "vitest";
import { mulberry32 } from "../../src/engine/city/city";
import { blurRow, carLight, planStreetLamps, type LampPlan } from "../../src/engine/renderer/gl/glLife";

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
