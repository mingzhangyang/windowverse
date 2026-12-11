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
 *  Lit runs of 10–35% of the frame width alternate with dark gaps of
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
  let x = -o.ext;
  while (x < end) {
    // a lit run…
    const runEnd = x + o.W * (0.1 + 0.25 * rnd());
    let xb = x + rnd() * o.spacing * 1.7;
    for (let xf = x + rnd() * o.spacing; xf < Math.min(runEnd, end); ) {
      if (rnd() < 0.17) {
        // a plaza: three lamps close together, a little brighter
        for (let k = 0; k < 3 && xf < end; k++, xf += o.spacing * 0.45) lamp(front, xf, yFront, dot * 0.75, 1.15);
      } else {
        lamp(front, xf, yFront, dot * 0.75, 1);
      }
      xf += o.spacing * (0.75 + 0.5 * rnd());
    }
    for (; xb < Math.min(runEnd, end); xb += o.spacing * 1.7 * (0.8 + 0.4 * rnd())) lamp(back, xb, yBack, dot * 0.5, 0.45);
    x = runEnd;
    // …then a dark gap, except where the message towers stand
    let gap = o.W * (0.025 + 0.06 * rnd());
    if (quiet(x) || quiet(x + gap)) gap = o.spacing * 0.8;
    x += gap;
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
