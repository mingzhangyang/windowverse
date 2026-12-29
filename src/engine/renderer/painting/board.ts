// The painted themes' canvas and brush.
//
// Everything on this board is laid down one brush stroke at a time, in flat
// colour. A stroke is a bundle of bristles: they land and lift at slightly
// different points, run dry along the way, and carry two colours that were
// never fully mixed. There is no highlight, groove or shadow on a stroke:
// the picture is made of colour, not of relief.
//
// The board is a plain RGBA array filled in JavaScript, so the same city is
// the same picture in every browser, and nothing is read back from a canvas.
import { hashSeed, mulberry32 } from "../../city/city";

export type Rgb = readonly [number, number, number];
export type Rand = () => number;

/** Chance with a memory for places. What is thrown at a place of a field is
 *  the same however much of the field is painted, and so is all that follows
 *  the field: a larger board holds the same picture, and more around it. */
export interface Dice extends Rand { field(): number; place(field: number, i: number, j: number): void }
const stir = (h: number, k: number) => { const m = Math.imul(h ^ k, 0x9e3779b1); return m ^ m >>> 15; };
export function dice(seed: string): Dice {
  const base = hashSeed(seed);
  let a = base, fields = 0;
  const next = () => {
    a = a + 0x6d2b79f5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return Object.assign(next, { field: () => ++fields, place: (f: number, i: number, j: number) => { a = stir(stir(stir(base, f), i), j); } });
}
const END = 1 << 30;

const ACROSS = 64, ALONG = 256;
/** How loaded each bristle is along the stroke, and how the two colours mix. */
let bristles: { load: Float32Array; mix: Float32Array; ends: Float32Array } | null = null;
function brush() {
  if (bristles) return bristles;
  const rand = mulberry32("skyletter-brush");
  const load = new Float32Array(ACROSS * ALONG), mix = new Float32Array(ACROSS * ALONG), ends = new Float32Array(ACROSS * 8);
  const row = (knots: number) => {
    const k = Array.from({ length: knots }, rand);
    return (x: number) => {
      const u = x * knots / ALONG, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f);
      return k[i % knots]! * (1 - s) + k[(i + 1) % knots]! * s;
    };
  };
  let own = rand(), tone = rand();
  for (let b = 0; b < ACROSS; b++) {
    // Neighbouring bristles are alike: streaks two or three hairs wide.
    own = own * 0.45 + rand() * 0.55;
    tone = tone * 0.6 + rand() * 0.4;
    const slow = row(6), quick = row(28), drift = row(4);
    for (let x = 0; x < ALONG; x++) {
      load[b * ALONG + x] = own * 0.5 + slow(x) * 0.32 + quick(x) * 0.18;
      mix[b * ALONG + x] = Math.min(1, Math.max(0, (tone * 0.7 + drift(x) * 0.3 - 0.5) * 2.1 + 0.5));
    }
  }
  for (let i = 0; i < ends.length; i++) ends[i] = rand();
  return bristles = { load, mix, ends };
}

export interface StrokeStyle {
  /** opacity of the paint */
  alpha?: number;
  /** the second colour on the brush */
  with?: Rgb;
  /** 0 a loaded brush … 1 a nearly dry one that skips */
  dry?: number;
  /** how far the ends fray, in brush widths */
  fray?: number;
  /** width at the start and the end, as a share of the full width */
  taper?: readonly [number, number];
  /** how round the ends are, in brush widths: 0.5 a half circle */
  round?: number;
}

/** Cells of `marks`, in picture units. */
const MARK = 4;

/** A picture measured in its own units, painted at `scale` pixels to the unit:
 *  the same strokes in the same places at every size. */
export class Board {
  readonly data: Uint8ClampedArray;
  /** the size in pixels */
  readonly pw: number;
  readonly ph: number;
  /** what stands in front: a coarse map, filled while `marking` */
  private readonly marks: Uint8Array;
  private readonly mw: number;
  marking = false;
  /** the stage, when what is painted here lies around it: left bare */
  hole: { left: number; top: number; right: number; bottom: number } | null = null;
  private mask = new Uint8Array(0);
  private tone = new Uint8Array(0);

  /** `x0`, `y0`: picture coordinates of the board's own corner. */
  constructor(readonly w: number, readonly h: number, readonly x0 = 0, readonly y0 = 0, private readonly rand: Rand = mulberry32(1), readonly scale = 1) {
    this.pw = Math.max(1, Math.round(w * scale));
    this.ph = Math.max(1, Math.round(h * scale));
    this.data = new Uint8ClampedArray(this.pw * this.ph * 4);
    this.mw = Math.ceil(w / MARK) + 1;
    this.marks = new Uint8Array(this.mw * (Math.ceil(h / MARK) + 1));
  }

  /** The hole in pixels, [left, top, right, bottom). */
  private bare(): readonly [number, number, number, number] {
    const { hole, scale, x0, y0 } = this;
    return hole ? [Math.round((hole.left - x0) * scale), Math.round((hole.top - y0) * scale), Math.round((hole.right - x0) * scale), Math.round((hole.bottom - y0) * scale)] : [0, 0, 0, 0];
  }

  fill(c: Rgb): void {
    const { data, pw, ph } = this, [l, t, r, b] = this.bare();
    for (let y = 0, i = 0; y < ph; y++) for (let x = 0; x < pw; x++, i += 4) {
      if (x >= l && x < r && y >= t && y < b) continue;
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
    }
  }

  /** Can a stroke that reaches this far from (x, y) leave paint here? */
  takes(x: number, y: number, reach: number): boolean {
    const { x0, y0, w, h, hole } = this;
    return x > x0 - reach && x < x0 + w + reach && y > y0 - reach && y < y0 + h + reach
      && !(hole && x > hole.left + reach && x < hole.right - reach && y > hole.top + reach && y < hole.bottom - reach);
  }

  /** Is this point behind something painted in the foreground? */
  covered(x: number, y: number): boolean {
    const mx = Math.floor((x - this.x0) / MARK), my = Math.floor((y - this.y0) / MARK);
    return mx >= 0 && my >= 0 && mx < this.mw && !!this.marks[my * this.mw + mx];
  }

  /** One stroke along a polyline [x, y, x, y, …]. */
  stroke(path: readonly number[], wide: number, color: Rgb, style: StrokeStyle = {}): void {
    const { pw: w, ph: h, scale } = this, n = path.length / 2;
    if (n < 2 || wide <= 0) return;
    const width = wide * scale, line = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) { line[i * 2] = (path[i * 2]! - this.x0) * scale; line[i * 2 + 1] = (path[i * 2 + 1]! - this.y0) * scale; }
    const { load, mix, ends } = brush();
    const alpha = style.alpha ?? 1, second = style.with ?? color, dry = style.dry ?? 0.25;
    const [from, to] = style.taper ?? [0.85, 0.7];
    const hw = Math.max(0.5, width / 2);
    const reach = hw + 1;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, total = 0;
    for (let i = 0; i < n; i++) {
      const x = line[i * 2]!, y = line[i * 2 + 1]!;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      if (i) total += Math.hypot(x - line[i * 2 - 2]!, y - line[i * 2 - 1]!);
    }
    const bx = Math.max(0, Math.floor(left - reach)), by = Math.max(0, Math.floor(top - reach));
    const ex = Math.min(w, Math.ceil(right + reach) + 1), ey = Math.min(h, Math.ceil(bottom + reach) + 1);
    const bw = ex - bx, bh = ey - by;
    // Numbers are drawn even for a stroke off the board: the rest of the
    // picture must not depend on where its edge happens to be.
    const row0 = Math.floor(this.rand() * ACROSS), col0 = Math.floor(this.rand() * ALONG), end0 = Math.floor(this.rand() * ends.length);
    if (bw <= 0 || bh <= 0 || total < 0.5) return;
    const [hl, ht, hr, hb] = this.bare();
    if (bx >= hl && ex <= hr && by >= ht && ey <= hb) return;
    if (this.mask.length < bw * bh) { this.mask = new Uint8Array(bw * bh * 2); this.tone = new Uint8Array(bw * bh * 2); }
    const { mask, tone } = this;
    // A short touch has a soft round end, a long sweep a ragged one.
    const fray = Math.min((style.fray ?? 0.8) * width, total * 0.2), tufts = Math.min(3 + wide * 0.3, 40), round = Math.min(width * (style.round ?? 0.3), total * (style.round ? 0.45 : 0.22));
    // A narrow stroke shows a few bristles, a wide one all of them.
    const hairs = Math.min(ACROSS - 1, Math.max(3, wide * 1.6)), pace = 7 / Math.max(2, width);
    let gone = 0;
    for (let i = 0; i + 1 < n; i++) {
      const ax = line[i * 2]!, ay = line[i * 2 + 1]!;
      const dx = line[i * 2 + 2]! - ax, dy = line[i * 2 + 3]! - ay, len = Math.hypot(dx, dy);
      if (len < 1e-3) continue;
      const ux = dx / len, uy = dy / len;
      // Bent strokes: overlap the pieces a little so no wedge opens outside a turn.
      const lap0 = i ? hw * 0.35 : 0, lap1 = i + 2 < n ? hw * 0.35 : 0;
      const yMin = Math.max(by, Math.floor(Math.min(ay, ay + dy) - reach)), yMax = Math.min(ey - 1, Math.ceil(Math.max(ay, ay + dy) + reach));
      for (let y = yMin; y <= yMax; y++) {
        const py = y + 0.5 - ay;
        // |across| ≤ reach and −lap0 ≤ along ≤ len + lap1, solved for x
        let lo = -Infinity, hi = Infinity;
        if (Math.abs(uy) > 1e-6) {
          const p = (py * ux - reach) / uy, q = (py * ux + reach) / uy;
          lo = Math.min(p, q); hi = Math.max(p, q);
        } else if (Math.abs(py) > reach) continue;
        if (Math.abs(ux) > 1e-6) {
          const p = (-lap0 - py * uy) / ux, q = (len + lap1 - py * uy) / ux;
          lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
        } else if (py * uy < -lap0 || py * uy > len + lap1) continue;
        const xa = Math.max(bx, Math.floor(ax + lo)), xb = Math.min(ex - 1, Math.ceil(ax + hi));
        for (let x = xa; x <= xb; x++) {
          const px = x + 0.5 - ax;
          const along = px * ux + py * uy, across = py * ux - px * uy;
          if (along < -lap0 || along > len + lap1) continue;
          const s = gone + along, u = s / total;
          const half = hw * (u < 0.2 ? from + (1 - from) * u * 5 : 1 + (to - 1) * (u - 0.2) * 1.25);
          let a = half - Math.abs(across) + 0.5;
          if (a <= 0) continue;
          if (a > 1) a = 1;
          const v = (across / width + 0.5) * hairs, b = Math.floor(v), f = v - b;
          const r0 = ((b + row0) & (ACROSS - 1)) * ALONG, r1 = ((b + 1 + row0) & (ACROSS - 1)) * ALONG;
          const e = (across / width + 0.5) * tufts, eb = Math.floor(e), ef = e - eb;
          const e0 = (eb + end0 + 64) % ends.length, e1 = (e0 + 1) % ends.length;
          const q = Math.min(1, Math.abs(across) / hw), cap = round * (1 - Math.sqrt(1 - q * q));
          const early = (ends[e0]! * (1 - ef) + ends[e1]! * ef) * fray * 0.55 + cap;
          const late = (ends[(e0 + 97) % ends.length]! * (1 - ef) + ends[(e1 + 97) % ends.length]! * ef) * fray + cap;
          const start = s - early, stop = total - late - s;
          if (start <= 0 || stop <= 0) continue;
          if (start < 1.4) a *= start / 1.4;
          if (stop < 1.4) a *= stop / 1.4;
          const at = (Math.floor(s * pace) + col0) & (ALONG - 1);
          if (dry > 0) {
            const paint = load[r0 + at]! * (1 - f) + load[r1 + at]! * f;
            const need = dry * (0.28 + 0.75 * u);
            a *= Math.min(1, Math.max(0, (paint - need) * 6 + 0.55));
          }
          const m = (y - by) * bw + x - bx, value = a * 255;
          if (value > mask[m]!) {
            mask[m] = value;
            tone[m] = (mix[r0 + at]! * (1 - f) + mix[r1 + at]! * f) * 255;
          }
        }
      }
      gone += len;
    }
    const { data, marks, mw, marking } = this, cell = 1 / (scale * MARK);
    const [r1, g1, b1] = color, dr = second[0] - r1, dg = second[1] - g1, db = second[2] - b1;
    for (let y = 0; y < bh; y++) {
      let m = y * bw, p = ((y + by) * w + bx) * 4;
      for (let x = 0; x < bw; x++, m++, p += 4) {
        const v = mask[m]!;
        if (!v) continue;
        mask[m] = 0;
        if (x + bx >= hl && x + bx < hr && y + by >= ht && y + by < hb) continue;
        const a = v / 255 * alpha, t = tone[m]! / 255, under = data[p + 3]! / 255;
        const out = a + under * (1 - a);
        if (out <= 0) continue;
        const k = a / out;
        data[p] = data[p]! + (r1 + dr * t - data[p]!) * k;
        data[p + 1] = data[p + 1]! + (g1 + dg * t - data[p + 1]!) * k;
        data[p + 2] = data[p + 2]! + (b1 + db * t - data[p + 2]!) * k;
        data[p + 3] = out * 255;
        if (marking && a > 0.5) marks[Math.floor((y + by) * cell) * mw + Math.floor((x + bx) * cell)] = 1;
      }
    }
  }
}

/** A straight or gently bowed stroke centred on (x, y). */
export function dab(b: Board, x: number, y: number, len: number, width: number, angle: number, bow: number, color: Rgb, style?: StrokeStyle): void {
  const c = Math.cos(angle) * len / 2, s = Math.sin(angle) * len / 2, k = bow * len;
  const nx = -Math.sin(angle) * k, ny = Math.cos(angle) * k;
  b.stroke(Math.abs(bow) < 0.02 || len < 6 ? [x - c, y - s, x + c, y + s]
    : [x - c, y - s, x - c * 0.4 + nx * 0.84, y - s * 0.4 + ny * 0.84, x + c * 0.4 + nx * 0.84, y + s * 0.4 + ny * 0.84, x + c, y + s], width, color, style);
}

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The colour as mixed this time: a little lighter or darker, warmer or cooler. */
export function vary(c: Rgb, rand: Rand, by: number): Rgb {
  const l = (rand() - 0.5) * 2 * by, w = (rand() - 0.5) * by;
  return [c[0] + l + w, c[1] + l, c[2] + l - w];
}
export const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length]!;
export const hex = (v: string): Rgb => { const n = parseInt(v.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
/** A colour along a list of [position, colour] stops. */
export function ramp(stops: readonly (readonly [number, Rgb])[], t: number): Rgb {
  if (t <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [p, c] = stops[i]!, [q, d] = stops[i - 1]!;
    if (t <= p) return mix(d, c, (t - q) / (p - q));
  }
  return stops[stops.length - 1]![1];
}

/** Points of a loose grid over a box in no particular order: even coverage
 *  without rows. The grid hangs from (`ax`, `ay`), so another box over the
 *  same field finds the same points. `takes`: points worth painting. */
export function scatter(rand: Dice, x0: number, y0: number, x1: number, y1: number, step: number, lay: (x: number, y: number) => void, stepY = step, ax = x0, ay = y0, takes?: (x: number, y: number) => boolean): void {
  const f = rand.field(), i0 = Math.floor((x0 - ax) / step + 1e-6), j0 = Math.floor((y0 - ay) / stepY + 1e-6);
  const cols = Math.ceil((x1 - ax) / step - 1e-6) - i0, rows = Math.ceil((y1 - ay) / stepY - 1e-6) - j0, n = Math.max(0, cols) * Math.max(0, rows);
  // Every point has its own turn, whoever else is there.
  const order = new Float64Array(n);
  for (let k = 0; k < n; k++) order[k] = (stir(stir(f, i0 + k % cols), j0 + Math.floor(k / cols)) >>> 0) * 1048576 + k;
  order.sort();
  for (const o of order) {
    const k = o % 1048576, i = i0 + k % cols, j = j0 + Math.floor(k / cols);
    rand.place(f, i, j);
    const x = ax + (i + rand()) * step, y = ay + (j + rand()) * stepY;
    if (!takes || takes(x, y)) lay(x, y);
  }
  rand.place(f, END, 0);
}

/** Places along a line, `step` apart from 0 on, from left to right. */
export function march(rand: Dice, x0: number, x1: number, step: number, lay: (x: number) => void): void {
  const f = rand.field();
  for (let i = Math.floor(x0 / step); i * step < x1; i++) { rand.place(f, i, 0); lay(i * step); }
  rand.place(f, END, 0);
}

/** Fill a shape [x, y, …] with strokes laid at `angle`: every stroke starts and
 *  ends near the outline, so the edge is painted, not cut. */
export function hatch(
  b: Board, rand: Rand, shape: readonly number[], angle: number, width: number, length: number,
  color: (x: number, y: number) => readonly [Rgb, Rgb], style: StrokeStyle = {}, loose = 0.35,
): void {
  const ux = Math.cos(angle), uy = Math.sin(angle), n = shape.length / 2;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const v = shape[i * 2 + 1]! * ux - shape[i * 2]! * uy; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const strokes: [number[], number][] = [];
  const rows = Math.max(1, Math.round((hi - lo) / (width * 0.62))), pitch = (hi - lo) / rows;
  for (let r = 0; r < rows; r++) {
    const v = lo + (r + 0.5) * pitch, cuts: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = shape[i * 2]!, ay = shape[i * 2 + 1]!, cx = shape[j * 2]!, cy = shape[j * 2 + 1]!;
      const va = ay * ux - ax * uy, vc = cy * ux - cx * uy;
      if ((va <= v) === (vc <= v)) continue;
      const t = (v - va) / (vc - va);
      cuts.push((ax + (cx - ax) * t) * ux + (ay + (cy - ay) * t) * uy);
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const s0 = cuts[i]!, s1 = cuts[i + 1]!;
      for (let s = s0 - rand() * length * 0.4; s < s1;) {
        const len = length * (0.7 + rand() * 0.6), a = Math.max(s0, s) + (rand() - 0.5) * width * loose, z = Math.min(s1, s + len) + (rand() - 0.5) * width * loose;
        s += len * 0.78;
        if (z - a < width * 0.35) continue;
        const v0 = v + (rand() - 0.5) * pitch * loose, v1 = v + (rand() - 0.5) * pitch * loose;
        // Either way round: a brush goes back and forth.
        const p = [a * ux - v0 * uy, a * uy + v0 * ux], q = [z * ux - v1 * uy, z * uy + v1 * ux];
        strokes.push([rand() < 0.5 ? [...p, ...q] : [...q, ...p], width * (0.85 + rand() * 0.4)]);
      }
    }
  }
  for (let i = strokes.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [strokes[i], strokes[j]] = [strokes[j]!, strokes[i]!]; }
  for (const [line, w] of strokes) {
    const [c, d] = color((line[0]! + line[2]!) / 2, (line[1]! + line[3]!) / 2);
    b.stroke(line, w, c, { fray: 0.35, dry: 0.2, taper: [0.95, 0.9], ...style, with: d });
  }
}
