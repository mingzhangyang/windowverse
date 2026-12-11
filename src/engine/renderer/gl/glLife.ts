// U19h · Street life for the light-first renderer: pure planners (no GL),
// so they can be unit-tested and stay deterministic.
//
// Night photographs of waterfront cities show the promenade as a string of
// lamps that is *not* regular: runs of lamps, brighter plazas where they
// crowd together, dark gaps (a park, a pier, a quay with no road), and a
// second, dimmer row on the street behind. Cars leave short streaks of
// light along their lane, and each run of lamps throws a pool of light on
// the towers above it, so the walls brighten and darken along the shore.
import type { RGB } from "./glLook";

export interface StreetLamp {
  x: number;
  y: number;
  /** radius of the lamp head (px) */
  r: number;
  /** linear colour × energy */
  rgb: RGB;
}

export interface LampPlan {
  W: number;
  H: number;
  horizon: number;
  /** how far past each frame edge the promenade continues (px) */
  ext: number;
  /** mean distance between lamps (px) */
  spacing: number;
  /** linear colours (luminance ≈ 1) the city burns, one picked per lamp */
  colours: RGB[];
  energy: number;
  /** x range under the message towers: no gaps, quieter lamps */
  quiet: [number, number] | null;
}

/** The waterfront lamps, front row then back row, seeded by `rnd`.
 *  Lit runs of 10–35% of the frame width (extended across message towers)
 *  alternate with dark gaps of
 *  2.5–8.5% (never under the message towers); about one lamp in six starts
 *  a plaza of three close, brighter lamps. The back row stands higher, at
 *  ~1.7× the spacing, smaller and at 45% of the energy, and goes dark with
 *  the same gaps. */
export function planStreetLamps(rnd: () => number, o: LampPlan): StreetLamp[] {
  const front: StreetLamp[] = [], back: StreetLamp[] = [];
  const dot = Math.max(0.9, o.H * 0.0021);
  const end = o.W + o.ext;
  const quiet = (x: number) => o.quiet !== null && x > o.quiet[0] && x < o.quiet[1];
  const lamp = (row: StreetLamp[], x: number, y: number, r: number, k: number) => {
    const c = o.colours[Math.floor(rnd() * o.colours.length)] ?? [1, 1, 1];
    const e = o.energy * (0.55 + 0.45 * rnd()) * k * (quiet(x) ? 0.45 : 1);
    row.push({ x, y, r, rgb: [c[0] * e, c[1] * e, c[2] * e] });
  };
  const yFront = o.horizon - o.H * 0.0068, yBack = o.horizon - o.H * 0.0105;
  // Leave room for the largest back-row step on either side: even the
  // last lamp before a gap and the first after it must be outside quiet.
  const margin = o.spacing * 1.7 * 1.2;
  let x = -o.ext;
  while (x < end) {
    let runEnd = x + o.W * (0.1 + 0.25 * rnd());
    const gap = o.W * (0.025 + 0.06 * rnd());
    // If the proposed gap overlaps the protected interval (including its
    // spacing margin), extend the SAME run across it. Restarting either row
    // there would leave a gap between two independently jittered runs.
    if (o.quiet && runEnd < o.quiet[1] + margin && runEnd + gap > o.quiet[0] - margin) {
      runEnd = o.quiet[1] + margin;
    }
    const limit = Math.min(runEnd, end);
    let xb = x + rnd() * o.spacing * 1.7;
    for (let xf = x + rnd() * o.spacing; xf < limit; ) {
      if (rnd() < 0.17) {
        // A plaza: up to three close lamps, never crossing the run edge.
        lamp(front, xf, yFront, dot * 0.75, 1.15);
        for (let k = 1; k < 3 && xf + o.spacing * 0.45 < limit; k++) {
          xf += o.spacing * 0.45;
          lamp(front, xf, yFront, dot * 0.75, 1.15);
        }
      } else {
        lamp(front, xf, yFront, dot * 0.75, 1);
      }
      xf += o.spacing * (0.75 + 0.5 * rnd());
    }
    for (; xb < limit; xb += o.spacing * 1.7 * (0.8 + 0.4 * rnd())) lamp(back, xb, yBack, dot * 0.5, 0.45);
    x = runEnd + gap;
  }
  return [...front, ...back];
}

/** Box-blur a row of RGBA floats in place along x, `passes` times
 *  (three passes ≈ a Gaussian). The mean is preserved away from the edges. */
export function blurRow(row: Float32Array, width: number, radius: number, passes = 3): void {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(width * 4);
  for (let p = 0; p < passes; p++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += row[Math.min(width - 1, Math.max(0, i)) * 4 + ch]!;
      for (let x = 0; x < width; x++) {
        tmp[x * 4 + ch] = sum / (2 * r + 1);
        const add = Math.min(width - 1, x + r + 1), sub = Math.max(0, x - r);
        sum += row[add * 4 + ch]! - row[sub * 4 + ch]!;
      }
    }
    for (let x = 0; x < width; x++) for (let ch = 0; ch < 3; ch++) row[x * 4 + ch] = tmp[x * 4 + ch]!;
  }
}

/** A car's light: a hot head and a streak behind it along the lane (the
 *  blur of its motion during the frame). Returns the two light ellipses as
 *  [cx, cy, rx, ry, k] with k the energy share. `dir` is +1 moving right. */
export function carLight(x: number, y: number, dot: number, dir: 1 | -1): [number, number, number, number, number][] {
  return [
    [x, y, dot * 0.5, dot * 0.4, 1],
    [x - dir * dot * 1.6, y, dot * 2, dot * 0.32, 0.22],
  ];
}

/** Build the sharp waterline emission row from the packed Float32 light
 *  instances. Compare the radius in buffer precision before camera scaling:
 *  a car streak has exactly 2*dot in scene space, while flat pools are wider. */
export function writeLampRow(row: Float32Array, d: Float32Array, n: number, stride: number, dot: number, disp: { s: number; tx: number }): void {
  row.fill(0);
  const W = row.length / 4, ax = W / 2;
  const maxRx = Math.fround(dot * 2);
  for (let k = 0; k < n; k++) {
    const o = k * stride;
    if (d[o + 12] !== 1 || d[o + 11]! > 0.5) continue; // waterline points only
    if (d[o + 7]! > d[o + 6]! || d[o + 6]! > maxRx) continue; // not the flat pools
    const rx = d[o + 6]! * disp.s;
    const cx = ax + (d[o + 4]! - ax) * disp.s + disp.tx;
    const r = d[o + 8]!, g0 = d[o + 9]!, b = d[o + 10]!;
    for (let x = Math.max(0, Math.floor(cx - rx * 2.5)); x <= Math.min(W - 1, Math.ceil(cx + rx * 2.5)); x++) {
      const u = (x + 0.5 - cx) / rx;
      const g = Math.exp(-u * u * 2);
      row[x * 4] = row[x * 4]! + r * g;
      row[x * 4 + 1] = row[x * 4 + 1]! + g0 * g;
      row[x * 4 + 2] = row[x * 4 + 2]! + b * g;
    }
  }
}
