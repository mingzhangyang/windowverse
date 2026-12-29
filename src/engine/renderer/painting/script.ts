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
  x: number; y: number; len: number; width: number; angle: number;
  /** the cells whose light it shows: row, column, … and what they add up to when fully lit */
  cells: number[];
  full: number;
}
export interface Letter { touches: Touch[]; /** its first row and column on the wall, or on the strip */ row: number; col: number; /** index of the wall, −1 on a strip */ wall: number; cols: number; rows: number }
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

/** Take a letter apart: again and again the broadest limb not yet painted. */
export function touchesOf(g: string, m: BrightnessMatrix): Touch[] | null {
  const size = m.length, k = Math.max(2, Math.round(FINE / Math.max(1, size))), n = size * k;
  if (!size || m[0]!.length !== size) return null;
  const fine = source.rasterize(g, n);
  if (fine.length !== n || !agrees(fine, m, k)) return null;
  // A blank edge all around spares every lookup its bounds.
  const pad = 16, wide = n + pad * 2, solid = new Uint8Array(wide * wide);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) solid[(y + pad) * wide + x + pad] = Number(fine[y]![x]! >= 0.5);
  const ink = (x: number, y: number) => solid[((y + pad + 0.5) | 0) * wide + ((x + pad + 0.5) | 0)]!;
  const reach = 11, broad = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (ink(x, y)) {
    let d = reach;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const q = i * i + j * j; if (q < d * d && !ink(x + i, y + j)) d = Math.sqrt(q); }
    broad[y * n + x] = d;
  }
  /** The straight stroke through (x, y) that runs furthest inside the ink. */
  const limb = (x: number, y: number, half: number, most = n * 0.5) => {
    let best = -1, angle = 0, back = 0, ahead = 0;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI, ux = Math.cos(a), uy = Math.sin(a), o = half * 0.68;
      // As long as the limb is as broad as here, not just somewhere inside it.
      const run = (s: number) => {
        let d = 0;
        inside: while (d < most) {
          const px = x + ux * s * (d + 1), py = y + uy * s * (d + 1);
          for (let q = -o; q <= o; q += o / Math.ceil(o)) if (!ink(px - uy * q, py + ux * q)) break inside;
          d++;
        }
        return d;
      };
      const b = run(-1), f = run(1);
      if (b + f > best) { best = b + f; angle = a; back = b; ahead = f; }
    }
    if (back + ahead > most) { ahead = Math.min(ahead, Math.max(most / 2, most - back)); back = most - ahead; }
    return { x: x + Math.cos(angle) * (ahead - back) / 2, y: y + Math.sin(angle) * (ahead - back) / 2, half, angle, len: ahead + back };
  };
  const limbs: ReturnType<typeof limb>[] = [], rest: [number, number, number][] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const half = broad[y * n + x]!;
    if (half < 1.1) continue;
    let top = half;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) top = Math.max(top, broad[(y + j) * n + x + i] ?? 0);
    if (half > top * 0.6) rest.push([x, y, half]);
    // Only from the middle of a limb, never from its edge.
    if ((x + y) % 2 === 0 && half > top * 0.86) limbs.push(limb(x, y, half));
  }
  const done = new Uint8Array(n * n), touches: Touch[] = [];
  const lay = ({ x: cx, y: cy, half, angle, len }: ReturnType<typeof limb>, share: number) => {
    // A little leaner than the type it follows, so close limbs stay apart.
    const ux = Math.cos(angle), uy = Math.sin(angle), under: number[] = [], paint: number[] = [], long = len + half * 1.9, broadth = Math.max(1.8, half * 2 - 1.6);
    let fresh = 0;
    for (let y = Math.max(0, Math.floor(cy - len / 2 - half - 1)); y <= Math.min(n - 1, cy + len / 2 + half + 1); y++) for (let x = Math.max(0, Math.floor(cx - len / 2 - half - 1)); x <= Math.min(n - 1, cx + len / 2 + half + 1); x++) {
      const along = Math.max(-len / 2, Math.min(len / 2, (x - cx) * ux + (y - cy) * uy));
      if (!ink(x, y) || Math.hypot(x - cx - ux * along, y - cy - uy * along) > half + 0.8) continue;
      under.push(y * n + x);
      if (Math.abs((x - cx) * ux + (y - cy) * uy) < long * 0.47 && Math.abs((y - cy) * ux - (x - cx) * uy) < broadth / 2 + 0.5) paint.push(y * n + x);
      if (!done[y * n + x]) fresh++;
    }
    if (fresh < under.length * share || fresh < 8) return false;
    const cells = new Set<number>(), list: number[] = [];
    for (const p of paint) done[p] = 1;
    for (const p of under) cells.add(Math.floor(p / n / k) * size + Math.floor(p % n / k));
    let full = 0;
    for (const c of cells) { const v = m[Math.floor(c / size)]![c % size]!; if (v > 0.05) { list.push(Math.floor(c / size), c % size); full += v; } }
    if (full > 0) touches.push({ x: (cx + 0.5) / k - 0.5, y: (cy + 0.5) / k - 0.5, len: long / k, width: broadth / k, angle, cells: list, full });
    return true;
  };
  // The long strokes first, as a hand would write them; then what they left out.
  for (const l of limbs.sort((a, b) => b.len + b.half * 4 - a.len - a.half * 4)) lay(l, 0.42);
  for (const [x, y, half] of rest.sort((a, b) => b[2] - a[2])) if (!done[y * n + x] && !lay(limb(x, y, half), 0.25)) lay(limb(x, y, half, half * 2.4), 0.12);
  return touches.length ? touches : null;
}

const taken = new Map<string, Touch[] | null>();
function touches(g: string, s: GlyphSnapshot): Touch[] | null {
  const key = `${g}|${s.width}|${s.data.join()}`;
  let t = taken.get(key);
  if (t === undefined) {
    if (taken.size > 400) taken.clear();
    taken.set(key, t = touchesOf(g, snapshotToMatrix(s)));
  }
  return t;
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
      letters.push({ touches: strokes, row: y - r0, col: x - c0, wall: page.wall, cols: s.width, rows: s.height });
    }
  }
  return { letters, claimed, whole: !!unit.strip && pages[0]!.v.every((r) => r.every((v) => !v)) };
}
