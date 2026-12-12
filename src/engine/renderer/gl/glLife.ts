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

// ---------------------------------------------------------------------
// U19i · The city in motion: things that pass. Closed-form in show time
// (seek, export and recording stay exact; a frozen clock freezes them).

/** A point of light: centre, radii (px), linear colour, energy. */
export interface PointLight { x: number; y: number; rx: number; ry: number; rgb: RGB; k: number }

/** A stable hash of a number to [0, 1). */
export function hash01(n: number): number {
  let h = Math.imul(((n * 2654435761) | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const frac = (v: number): number => v - Math.floor(v);

/** Which crossing of a recurring visitor is under way at `tMs`, if any:
 *  every `periodMs` one may pass (`skip` of them do not), taking `spanMs`.
 *  Returns the cycle number and the progress 0..1, or null. */
export function crossingAt(seed: number, tMs: number, periodMs: number, spanMs: number, skip: number): { cycle: number; u: number } | null {
  const t = tMs + hash01(seed) * periodMs;
  const cycle = Math.floor(t / periodMs);
  const tc = t - cycle * periodMs;
  if (tc > spanMs || hash01(seed * 31 + cycle) < skip) return null;
  return { cycle, u: tc / spanMs };
}

const WHITE: RGB = [1, 0.95, 0.88], RED: RGB = [1, 0.06, 0.04], GREEN: RGB = [0.1, 1, 0.35], WARM: RGB = [1, 0.62, 0.3];

/** An airliner crossing the sky: a steady light, a red beacon (1 Hz) and a
 *  white double strobe on its tail (every 1.5 s). About every 46 s, a
 *  quarter of the crossings skipped, each taking 30 s, at 7–23% of the
 *  height and gently climbing or descending. */
export function aircraftAt(seed: number, tMs: number, W: number, H: number): PointLight[] {
  const c = crossingAt(seed, tMs, 46_000, 30_000, 0.25);
  if (!c) return [];
  const h = (k: number) => hash01(seed * 131 + c.cycle * 17 + k);
  const dir = h(1) < 0.5 ? 1 : -1;
  const x = dir > 0 ? -0.06 * W + 1.12 * W * c.u : 1.06 * W - 1.12 * W * c.u;
  const y = H * (0.07 + 0.16 * h(2)) + H * 0.025 * (c.u - 0.5) * (h(3) < 0.5 ? 1 : -1);
  const dot = Math.max(0.8, H * 0.0016);
  const s = (c.u * 30_000) / 1000 + h(4) * 10;
  // a steady white light and the wingtips' red (left) and green (right)
  const out: PointLight[] = [
    { x, y, rx: dot * 0.6, ry: dot * 0.6, rgb: WHITE, k: 1.1 },
    { x: x - dot * 1.5, y, rx: dot * 0.5, ry: dot * 0.5, rgb: RED, k: 1.4 },
    { x: x + dot * 1.5, y, rx: dot * 0.5, ry: dot * 0.5, rgb: GREEN, k: 1.2 },
  ];
  if (frac(s + 0.3) < 0.12) out.push({ x, y: y + dot * 0.9, rx: dot * 0.7, ry: dot * 0.7, rgb: RED, k: 3.5 });
  const f = frac(s / 1.5);
  if (f < 0.03 || (f > 0.08 && f < 0.11)) out.push({ x: x - dir * dot * 2, y, rx: dot * 0.6, ry: dot * 0.6, rgb: WHITE, k: 7 });
  return out;
}

/** A boat crossing the water: masthead light, a green (heading right) or
 *  red side light, three warm cabin windows, and below each a soft streak
 *  of its reflection. About every 90 s, three in ten skipped, each taking
 *  70 s, 15–40% of the way from the horizon to the bottom (nearer boats
 *  are bigger). */
export function boatFrameAt(seed: number, tMs: number, W: number, H: number, horizon: number) {
  const c = crossingAt(seed + 7, tMs, 90_000, 70_000, 0.3);
  if (!c) return null;
  const h = (k: number) => hash01(seed * 977 + c.cycle * 23 + k);
  const dir = h(1) < 0.5 ? 1 : -1;
  const z = 0.15 + 0.25 * h(2);
  const y = horizon + (H - horizon) * z;
  const sc = 0.9 + 1.6 * z;
  const x = dir > 0 ? -0.08 * W + 1.16 * W * c.u : 1.08 * W - 1.16 * W * c.u;
  const dot = Math.max(0.9, H * 0.0019) * sc;
  const lights: PointLight[] = [
    { x, y: y - H * 0.016 * sc, rx: dot * 0.6, ry: dot * 0.6, rgb: WHITE, k: 2.2 },
    { x: x + dir * dot * 2, y: y - H * 0.004 * sc, rx: dot * 0.55, ry: dot * 0.55, rgb: dir > 0 ? GREEN : RED, k: 2 },
  ];
  for (let i = 1; i <= 3; i++) lights.push({ x: x - dir * i * dot * 1.6, y: y - H * 0.006 * sc, rx: dot * 0.5, ry: dot * 0.4, rgb: WARM, k: 0.9 });
  const out = [...lights];
  for (const l of lights) out.push({ x: l.x, y: y + (y - l.y) + H * 0.004 * sc, rx: dot * 0.7, ry: H * 0.01 * sc, rgb: l.rgb, k: l.k * 0.35 });
  // One pose drives the lights and the water pass. Taper the wake at the
  // ends of the padded crossing, including when the boat leaves the frame.
  const fade = Math.min(1, 40 * Math.min(c.u, 1 - c.u));
  return { lights: out, x, y, dir, scale: sc, fade };
}

export function boatAt(seed: number, tMs: number, W: number, H: number, horizon: number): PointLight[] {
  return boatFrameAt(seed, tMs, W, H, horizon)?.lights ?? [];
}
