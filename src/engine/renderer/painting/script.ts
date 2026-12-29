// A letter as the brush writes it.
//
// The timeline knows a letter as some 24 × 24 cells of light, too few to
// tell 意 from 愿. The painter looks at the letter itself: it is taken apart
// into strokes that follow its limbs, and each stroke is lit by the cells it
// passes over. A letter that cannot be found this way is painted cell by cell.
import { CanvasGlyphSource, segmentGraphemes, snapshotToMatrix, type BrightnessMatrix, type GlyphSnapshot } from "../../glyph/glyph";
import type { PlaybackUnit } from "../../engine";
import type { Grid } from "./letters";

/** One stroke, in cells of the letter's own grid. */
export interface Touch {
  /** where the brush goes: x, y, x, y … */
  path: number[];
  width: number;
  /** the cells whose light it shows: row, column, … and what they add up to when fully lit */
  cells: number[];
  full: number;
}
export interface Letter { g: string; /** 0, or 1 for every other one of the same letter */ twin: number; touches: Touch[]; /** its first row and column on the wall, or on the strip */ row: number; col: number; /** index of the wall, −1 on a strip */ wall: number; cols: number; rows: number }
export interface Writing {
  letters: Letter[];
  /** per wall: cells that belong to a letter found here */
  claimed: Uint8Array[];
  /** a strip whose letters were all found */
  whole: boolean;
}

/** Fine pixels across the letter's grid. */
const FINE = 72;
const source = new CanvasGlyphSource({ supersample: 2 });

function agrees(fine: BrightnessMatrix, m: BrightnessMatrix, k: number): boolean {
  let both = 0, any = 0;
  m.forEach((row, y) => row.forEach((v, x) => {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += fine[y * k + j]![x * k + i]!;
    s /= k * k;
    both += Math.min(s, v); any += Math.max(s, v);
  }));
  return any > 0 && both / any > 0.7;
}

/** Take a letter apart: again and again the longest limb not yet painted. */
export function touchesOf(g: string, m: BrightnessMatrix): Touch[] | null {
  const size = m.length, k = Math.max(2, Math.round(FINE / Math.max(1, size))), n = size * k;
  if (!size || m[0]!.length !== size) return null;
  const fine = source.rasterize(g, n);
  if (fine.length !== n || !agrees(fine, m, k)) return null;
  // A blank edge all around spares every lookup its bounds.
  const pad = 16, wide = n + pad * 2, solid = new Uint8Array(wide * wide);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) solid[(y + pad) * wide + x + pad] = Number(fine[y]![x]! >= 0.5);
  const ink = (x: number, y: number) => solid[((y + pad + 0.5) | 0) * wide + ((x + pad + 0.5) | 0)]!;
  // No brush is broader than this: a solid heart is filled stroke by stroke.
  const reach = 5, broad = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (ink(x, y)) {
    let d = reach;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const q = i * i + j * j; if (q < d * d && !ink(x + i, y + j)) d = Math.sqrt(q); }
    broad[y * n + x] = d;
  }
  const depth = (x: number, y: number) => broad[((y + 0.5) | 0) * n + ((x + 0.5) | 0)] ?? 0;
  /** The way the limb runs at (x, y): the straight line that stays longest inside it. */
  const course = (x: number, y: number, half: number) => {
    let best = -1, angle = 0;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI, ux = Math.cos(a), uy = Math.sin(a), o = half * 0.68;
      const run = (s: number) => {
        let d = 0;
        inside: while (d < half * 7) {
          const px = x + ux * s * (d + 1), py = y + uy * s * (d + 1);
          for (let q = -o; q <= o; q += o / Math.ceil(o)) if (!ink(px - uy * q, py + ux * q)) break inside;
          d++;
        }
        return d;
      };
      const d = run(-1) + run(1);
      if (d > best) { best = d; angle = a; }
    }
    return angle;
  };
  // 横折 is a corner; an s is all bends.
  const corner = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(g) ? 0.8 : 1.6;
  interface Limb { path: number[]; half: number; len: number }
  /** Follow the limb both ways from (x, y), as a hand would: along its
   *  middle, round its bends, straight on where it crosses another. */
  const limb = (x: number, y: number, half: number, most = n * 0.62): Limb => {
    const angle = course(x, y, half), step = Math.max(1.4, half * 0.6), walk = (from: number) => {
      const out: number[] = [], turns: number[] = [];
      let cx = x, cy = y, a = from;
      for (let d = step; d < most / 2; d += step) {
        let best = -Infinity, to = a;
        for (let t = -4; t <= 4; t++) {
          const v = a + t * 0.13, room = Math.min(half * 1.1, depth(cx + Math.cos(v) * step, cy + Math.sin(v) * step)) + 0.6 * Math.min(half * 1.1, depth(cx + Math.cos(v) * step * 2.4, cy + Math.sin(v) * step * 2.4)), worth = room - Math.abs(t) * half * 0.045;
          if (worth > best) { best = worth; to = v; }
        }
        cx += Math.cos(to) * step; cy += Math.sin(to) * step;
        if (depth(cx, cy) < half * 0.66) break;
        // Round a bend, but not round a corner: there the next stroke begins.
        turns.push(to - a);
        if (Math.abs(turns.slice(-4).reduce((v, w) => v + w, 0)) > corner) { out.length = Math.max(0, out.length - 4); break; }
        if (Math.abs(turns.reduce((v, w) => v + w, 0)) > 2.2) break;
        a = to;
        out.push(cx, cy);
      }
      return out;
    };
    const ahead = walk(angle), back = walk(angle + Math.PI), path: number[] = [];
    for (let i = back.length - 2; i >= 0; i -= 2) path.push(back[i]!, back[i + 1]!);
    path.push(x, y, ...ahead);
    for (let k = 0; k < 2; k++) for (let i = 2; i < path.length - 2; i++) path[i] = (path[i - 2]! + 2 * path[i]! + path[i + 2]!) / 4;
    return { path, half, len: (path.length / 2 - 1) * step };
  };
  const limbs: Limb[] = [], rest: [number, number, number][] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const half = broad[y * n + x]!;
    if (half < 1.1) continue;
    let top = half;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) top = Math.max(top, broad[(y + j) * n + x + i] ?? 0);
    if (half > top * 0.6) rest.push([x, y, half]);
    // Only from the middle of a limb, never from its edge.
    if ((x + y) % 2 === 0 && half > top * 0.86) limbs.push(limb(x, y, half));
  }
  const done = new Uint8Array(n * n), seen = new Int32Array(n * n), touches: Touch[] = [];
  let round = 0;
  const lay = ({ path, half }: Limb, share: number) => {
    // A little leaner than the type it follows, so close limbs stay apart.
    const breadth = Math.max(1.8, half * 2 - 1.3), under: number[] = [], r = half + 0.8, m0 = path.length;
    let fresh = 0;
    round++;
    for (let i = 0; i < m0; i += 2) for (let y = Math.max(0, Math.ceil(path[i + 1]! - r)); y <= Math.min(n - 1, path[i + 1]! + r); y++) for (let x = Math.max(0, Math.ceil(path[i]! - r)); x <= Math.min(n - 1, path[i]! + r); x++) {
      const p = y * n + x;
      if (seen[p] === round || !ink(x, y) || Math.hypot(x - path[i]!, y - path[i + 1]!) > r) continue;
      seen[p] = round;
      under.push(p);
      if (!done[p]) fresh++;
    }
    if (fresh < under.length * share || fresh < 8) return false;
    const cells = new Set<number>(), list: number[] = [];
    for (const p of under) {
      cells.add(Math.floor(p / n / k) * size + Math.floor(p % n / k));
      for (let i = 0; i < m0; i += 2) if (Math.hypot(p % n - path[i]!, Math.floor(p / n) - path[i + 1]!) < breadth / 2 + 0.6) { done[p] = 1; break; }
    }
    let full = 0;
    for (const c of cells) { const v = m[Math.floor(c / size)]![c % size]!; if (v > 0.05) { list.push(Math.floor(c / size), c % size); full += v; } }
    if (full <= 0) return false;
    // The brush is set down and lifted a little beyond the middle line's ends.
    const more = (i: number, j: number) => { const dx = path[i]! - path[j]!, dy = path[i + 1]! - path[j + 1]!, d = Math.hypot(dx, dy) || 1; return [path[i]! + dx / d * half * 0.55, path[i + 1]! + dy / d * half * 0.55]; };
    const line = m0 > 2 ? [...more(0, 2), ...path.slice(2, -2), ...more(m0 - 2, m0 - 4)] : [path[0]! - half * 0.8, path[1]!, path[0]! + half * 0.8, path[1]!];
    touches.push({ path: line.map((v) => (v + 0.5) / k - 0.5), width: breadth / k, cells: list, full });
    return true;
  };
  // The long strokes first; then what they left out.
  for (const l of limbs.sort((a, b) => b.len + b.half * 4 - a.len - a.half * 4)) lay(l, 0.42);
  for (const [x, y, half] of rest.sort((a, b) => b[2] - a[2])) if (!done[y * n + x] && !lay(limb(x, y, half), 0.25)) lay(limb(x, y, half, half * 3), 0.12);
  return touches.length ? touches : null;
}

const taken = new Map<string, Touch[] | null>();
/** The strokes of a letter, worked out once. */
function touches(g: string, s: GlyphSnapshot): Touch[] | null {
  const key = `${g}|${s.width}|${s.data.join()}`;
  let t = taken.get(key);
  if (t === undefined) {
    if (taken.size > 2000) taken.clear();
    taken.set(key, t = touchesOf(g, snapshotToMatrix(s)));
  }
  return t;
}

/** Work out the strokes of these units ahead of the frame that needs them, a
 *  letter at a time so that nothing else waits long. */
export async function practise(units: readonly PlaybackUnit[], glyph: (g: string) => GlyphSnapshot | undefined, go: () => boolean): Promise<void> {
  for (const g of new Set(units.flatMap((u) => segmentGraphemes(u.text)))) {
    const s = glyph(g);
    if (!s || !s.data.some((v) => v > 0.05)) continue;
    await new Promise((r) => setTimeout(r, 0));
    if (!go()) return;
    touches(g, s);
  }
}

/** Find each letter of a unit among its cells: the same values in the same
 *  places, wherever the mapper has put them. */
export function writingOf(unit: PlaybackUnit, grids: readonly Grid[], glyph: (g: string) => GlyphSnapshot | undefined): Writing {
  const claimed = grids.map((g) => new Uint8Array(g.rows * g.cols));
  const pages = unit.strip ? [{ wall: -1, rows: unit.strip.rows, cols: unit.strip.cols, v: unit.strip.data.map((r) => r.map((v) => v > 0.05 ? v : 0)) }]
    : grids.map((g, wall) => ({ wall, rows: g.rows, cols: g.cols, v: Array.from({ length: g.rows }, () => new Array<number>(g.cols).fill(0)) }));
  if (!unit.strip) { const at = new Map(grids.map((g, i) => [g.id, i])); for (const p of unit.map.placements) { const i = at.get(p.buildingId); if (i !== undefined && pages[i]!.v[p.row]) pages[i]!.v[p.row]![p.col] = p.brightness; } }
  const wanted = [...new Set(segmentGraphemes(unit.text))].flatMap((g) => {
    const s = glyph(g), cells: [number, number, number][] = [];
    s?.data.forEach((v, i) => { if (v > 0.05) cells.push([Math.floor(i / s.width), i % s.width, v]); });
    return s && cells.length ? [{ g, s, cells }] : [];
  }).sort((a, b) => b.cells.length - a.cells.length);
  const letters: Letter[] = [];
  for (const { g, s, cells } of wanted) {
    const [r0, c0, v0] = cells[0]!;
    let strokes: Touch[] | null | undefined;
    for (const page of pages) for (let y = 0; y < page.rows; y++) for (let x = 0; x < page.cols; x++) {
      if (page.v[y]![x] !== v0 || !cells.every(([r, c, v]) => page.v[y + r - r0]?.[x + c - c0] === v)) continue;
      strokes ??= touches(g, s);
      if (!strokes) break;
      for (const [r, c] of cells) { page.v[y + r - r0]![x + c - c0] = 0; if (page.wall >= 0) claimed[page.wall]![(y + r - r0) * page.cols + x + c - c0] = 1; }
      letters.push({ g, twin: letters.filter((l) => l.g === g).length % 2, touches: strokes, row: y - r0, col: x - c0, wall: page.wall, cols: s.width, rows: s.height });
    }
  }
  return { letters, claimed, whole: !!unit.strip && pages[0]!.v.every((r) => r.every((v) => !v)) };
}
