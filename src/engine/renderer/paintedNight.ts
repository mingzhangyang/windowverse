// Painted Night (夜色油画): the theme's oil-painting finish. Everything here
// is decoration only — it never moves a mapped window, never changes a
// glyph's colour or brightness, and never paints over the message:
//
//  * brush dabs are baked into the static sky/water layer and onto the
//    building bodies in the structure cache, i.e. UNDER the lit windows;
//  * bare trees stand in the foreground, clipped to the space beside the
//    message (the plan's keep-clear span, plus a parallax margin);
//  * falling gold leaves are skipped inside the live text bounds.
//
// All randomness is seeded (mulberry32), and the per-frame leaves are a
// closed-form function of time, so seeking stays exact.

import { WIN_W, bayCells } from "../city/windowGrid";
import { mulberry32 } from "../city/city";
import type { Bounds } from "./camera";
import { brushStroke, rgbOf } from "./brush";

export const PAINTED_THEME = "painted-night";

/** Teal-to-turquoise dab colours for sky and walls, plus warm accents. */
const COOL_DABS = ["34,104,124", "48,128,146", "22,80,100", "64,148,160", "28,92,116", "82,160,166"];
const WARM_DABS = ["240,180,92", "226,150,70", "250,208,120"];
/** Lighter turquoise for the stucco: the walls glow in the reference. */
const WALL_DABS = ["64,150,164", "84,170,178", "52,132,150", "100,182,186", "44,118,138"];
const LEAF_DABS = ["236,168,70", "214,132,52", "248,196,96", "196,110,44", "226,120,40", "250,214,120"];

export type Rand = () => number;
export const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length]!;

/** One short, slightly curved brush dab, with bristle marks (brush.ts). */
export function dab(c: any, x: number, y: number, len: number, wid: number, angle: number, rgb: string, alpha: number): void {
  const [r, g, b] = rgbOf(rgb);
  brushStroke(c, x, y, len, wid, angle, r, g, b, alpha);
}

/** A smooth, seeded flow direction, so neighbouring dabs lean together
 *  the way a painter's strokes do (no per-dab random orientation). */
function flow(x: number, y: number, H: number, phase: number): number {
  const u = x / H, v = y / H;
  return Math.sin(u * 3.1 + phase) * 0.55 + Math.cos(v * 4.3 - phase * 0.7) * 0.4 + Math.sin((u + v) * 7.7 + phase * 1.9) * 0.18;
}

/** Static layer, after the sky and before the distant skyline: the sky as
 *  visible brushwork, with the glittering gold flecks of the reference. */
export function paintBrushSky(s: any, seed: number, W: number, H: number, horizon: number): void {
  const rand = mulberry32(`${seed}|painted-sky`);
  const phase = rand() * Math.PI * 2;
  const unit = Math.max(1, H / 720);
  s.save();
  s.lineCap = "round";
  const count = Math.round((W * horizon) / (90 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * horizon;
    const depth = y / horizon; // brighter, looser strokes toward the horizon
    const rgb = pick(rand, COOL_DABS);
    dab(s, x, y, (5 + rand() * 4) * unit, (3.2 + rand() * 2.6) * unit, flow(x, y, H, phase),
      rgb, 0.06 + rand() * 0.08 + depth * 0.04);
  }
  // Gold and pale-green flecks: denser high in the sky, like light caught
  // in the paint; a few are small crosses that read as glints.
  const flecks = Math.round((W * horizon) / (1400 * unit * unit));
  for (let i = 0; i < flecks; i++) {
    const x = rand() * W, y = Math.pow(rand(), 1.4) * horizon * 0.92;
    const r = (0.6 + rand() * 1.3) * unit;
    const rgb = rand() < 0.75 ? pick(rand, WARM_DABS) : "190,226,150";
    s.fillStyle = `rgba(${rgb},${(0.35 + rand() * 0.45).toFixed(3)})`;
    s.beginPath();
    s.arc(x, y, r, 0, Math.PI * 2);
    s.fill();
  }
  s.restore();
}

/** Static layer, over the water base: the band becomes a wet cobblestone
 *  square. Stones shrink toward the horizon; a few are warmed by the lamps.
 *  The per-frame reflections are drawn on top of this. */
export function paintCobbles(s: any, seed: number, W: number, H: number, horizon: number): void {
  const rand = mulberry32(`${seed}|painted-cobbles`);
  const unit = Math.max(1, H / 720);
  const depth = H - horizon;
  if (depth <= 0) return;
  s.save();
  let y = horizon + 1.5 * unit;
  let row = 0;
  while (y < H) {
    const t = (y - horizon) / depth; // 0 at the horizon, 1 at the viewer
    const sh = (1.4 + t * 5.5) * unit;
    const sw = sh * (1.7 + rand() * 0.3);
    const offset = (row % 2) * sw * 0.5;
    for (let x = -sw + offset; x < W + sw; x += sw * (0.95 + rand() * 0.2)) {
      const warm = rand() < 0.05 + t * 0.04;
      const rgb = warm ? pick(rand, WARM_DABS) : pick(rand, COOL_DABS);
      const a = warm ? 0.10 + rand() * 0.12 : 0.10 + rand() * 0.16;
      s.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
      s.beginPath();
      s.ellipse(x, y + (rand() - 0.5) * sh * 0.3, sw * 0.42, sh * 0.36, 0, 0, Math.PI * 2);
      s.fill();
      // the dark joint below each stone
      if (t > 0.15) {
        s.fillStyle = `rgba(4,18,26,${(0.10 + t * 0.12).toFixed(3)})`;
        s.fillRect(x - sw * 0.4, y + sh * 0.38, sw * 0.8, Math.max(0.5, sh * 0.12));
      }
    }
    y += sh * 0.92;
    row++;
  }
  s.restore();
}

export interface PaintedBranch { x0: number; y0: number; x1: number; y1: number; w: number }
export interface PaintedTree { branches: PaintedBranch[]; leaves: [number, number, number, string][] }
export interface PaintedTreePlan { trees: PaintedTree[]; top: number; clear: { min: number; max: number } }

/** Bare trees standing on the near shore, one or two per side, rising high
 *  into the frame like the reference's plane trees. Returns no trees when
 *  the side space is too narrow; branches are clipped to `clear` when drawn. */
export function planPaintedTrees(
  seed: number, W: number, H: number, shoreTop: number, keepClear: { min: number; max: number },
): PaintedTreePlan {
  const rand = mulberry32(`${seed}|painted-trees|${Math.round((W / H) * 100)}`);
  // Extra margin: the foreground moves with a stronger parallax than the
  // facades, so a camera pan must not slide a branch over the message.
  const margin = H * 0.05;
  const clear = { min: keepClear.min - margin, max: keepClear.max + margin };
  const trees: PaintedTree[] = [];
  let top = shoreTop;
  const grow = (x: number, height: number, lean: number) => {
    const branches: PaintedBranch[] = [];
    const leaves: PaintedTree["leaves"] = [];
    const trunkW = Math.max(2, H * 0.016 * (height / (H * 0.6)));
    // Branches grow away from the message instead of being cut at its edge:
    // a branch that would reach into the cleared span (plus its leaf spread)
    // is mirrored back toward the tree's own side, or dropped.
    const blocked = (px: number, pad: number) => px > clear.min - pad && px < clear.max + pad;
    const rec = (x0: number, y0: number, len: number, angle0: number, w: number, depth: number) => {
      let angle = angle0;
      let x1 = x0 + Math.cos(angle) * len, y1 = y0 + Math.sin(angle) * len;
      if (blocked(x1, len * 0.9)) {
        angle = Math.PI - angle;
        x1 = x0 + Math.cos(angle) * len; y1 = y0 + Math.sin(angle) * len;
        if (blocked(x1, len * 0.9)) return;
      }
      branches.push({ x0, y0, x1, y1, w });
      top = Math.min(top, y1);
      // The crown keeps a good share of its autumn leaves, in clusters
      // round the outer twigs (the reference's orange-gold masses).
      if (depth >= 3) {
        const n = depth >= 5 || w < 0.5 ? 7 + Math.floor(rand() * 7) : 2 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const lx = x1 + (rand() - 0.5) * len * 1.6, ly = y1 + (rand() - 0.5) * len * 1.2;
          const lr = Math.max(0.9, H * (0.0022 + rand() * 0.003)), rgb = pick(rand, LEAF_DABS);
          if (!blocked(lx, lr * 2)) leaves.push([lx, ly, lr, rgb]);
        }
      }
      if (depth >= 5 || w < 0.5) return;
      const kids = depth < 1 ? 2 : 2 + (rand() < 0.4 ? 1 : 0);
      for (let k = 0; k < kids; k++) {
        const spread = (k / Math.max(1, kids - 1) - 0.5) * (0.9 + rand() * 0.5);
        rec(x1, y1, len * (0.62 + rand() * 0.18), angle + spread + (rand() - 0.5) * 0.25, w * 0.62, depth + 1);
      }
    };
    // A slim, slightly crooked trunk carries most of the height.
    let y = shoreTop + H * 0.01, cx = x;
    const segs = 4;
    const trunkLen = height * 0.55;
    for (let i = 0; i < segs; i++) {
      const nx = cx + lean * trunkLen / segs + (rand() - 0.5) * H * 0.006;
      const ny = y - trunkLen / segs;
      branches.push({ x0: cx, y0: y, x1: nx, y1: ny, w: trunkW * (1 - i * 0.12) });
      cx = nx; y = ny;
    }
    rec(cx, y, height * 0.2, -Math.PI / 2 + lean * 0.6, trunkW * 0.62, 0);
    trees.push({ branches, leaves });
  };
  const sides: [number, number][] = [[0, clear.min], [clear.max, W]];
  for (const [lo, hi] of sides) {
    const space = hi - lo;
    if (space < H * 0.05) continue;
    const fromLeft = lo === 0;
    const count = space > H * 0.45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const f = (i + 0.35 + rand() * 0.3) / count;
      const x = fromLeft ? hi - space * f : lo + space * f;
      const height = H * (0.55 + rand() * 0.25) * (i ? 0.8 : 1);
      grow(x, height, (fromLeft ? -1 : 1) * (0.05 + rand() * 0.1));
    }
  }
  return { trees, top, clear };
}

/** Bounds of one planned tree (branches, their stroke width and leaves). */
export function paintedTreeBounds(t: PaintedTree): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of t.branches) {
    const p = b.w;
    minX = Math.min(minX, b.x0 - p, b.x1 - p); maxX = Math.max(maxX, b.x0 + p, b.x1 + p);
    minY = Math.min(minY, b.y0 - p, b.y1 - p); maxY = Math.max(maxY, b.y0 + p, b.y1 + p);
  }
  for (const [x, y, r] of t.leaves) {
    minX = Math.min(minX, x - r * 1.5); maxX = Math.max(maxX, x + r * 1.5);
    minY = Math.min(minY, y - r * 1.5); maxY = Math.max(maxY, y + r * 1.5);
  }
  return { minX: Math.floor(minX) - 1, minY: Math.floor(minY) - 1, maxX: Math.ceil(maxX) + 1, maxY: Math.ceil(maxY) + 1 };
}

/** Draw the planned trees (foreground cache). */
export function paintPaintedTrees(c: any, plan: PaintedTreePlan, W: number, H: number, ext: number, fill: string): void {
  if (!plan.trees.length) return;
  c.save();
  c.beginPath();
  c.rect(-ext, -H, plan.clear.min + ext, H * 3);
  c.rect(plan.clear.max, -H, W + ext - plan.clear.max, H * 3);
  c.clip();
  c.lineCap = "round";
  c.strokeStyle = fill;
  for (const t of plan.trees) {
    for (const b of t.branches) {
      c.lineWidth = b.w;
      c.beginPath();
      c.moveTo(b.x0, b.y0);
      c.lineTo(b.x1, b.y1);
      c.stroke();
    }
  }
  // bark: a cool rim of sky light down one side of every thick limb
  c.strokeStyle = "rgba(96,150,160,0.32)";
  for (const t of plan.trees) {
    for (const b of t.branches) {
      if (b.w < 2.5) continue;
      const off = b.w * 0.3; // the rim faces the sky on the left
      c.lineWidth = b.w * 0.22;
      c.beginPath();
      c.moveTo(b.x0 - off, b.y0);
      c.lineTo(b.x1 - off, b.y1);
      c.stroke();
    }
  }
  // the leaves, lit by the street: small brush dabs round the outer twigs
  for (const t of plan.trees) {
    for (const [x, y, r, rgb] of t.leaves) {
      dab(c, x, y, r * 3, r * 1.9, ((x * 13 + y * 7) % 31) / 31 * Math.PI, rgb, 0.86);
    }
  }
  c.restore();
}

/** Per frame (quality 0): a few gold leaves drifting down through the
 *  scene. Closed-form in time; never drawn inside the live text bounds. */
export function drawFallingLeaves(ctx: any, seed: number, W: number, H: number, timeMs: number, avoid: Bounds | null): void {
  const rand = mulberry32(`${seed}|painted-leaves`);
  const unit = Math.max(1, H / 720);
  const n = 26;
  const t = timeMs / 1000;
  for (let i = 0; i < n; i++) {
    const x0 = rand() * W, speed = (0.035 + rand() * 0.05) * H, sway = (10 + rand() * 18) * unit;
    const period = 2.2 + rand() * 2.4, start = rand() * H * 1.2, size = (1.4 + rand() * 1.8) * unit;
    const rgb = pick(rand, LEAF_DABS);
    const span = H * 1.2;
    const y = ((start + t * speed) % span) - H * 0.1;
    const x = x0 + Math.sin(t * (Math.PI * 2 / period) + i) * sway + t * 4 * unit;
    const px = ((x % (W + 40)) + W + 40) % (W + 40) - 20;
    // The ellipse's longest radius is size*1.4 whatever its spin; keep the
    // whole leaf, plus a pixel of anti-aliasing, clear of the message.
    const m = Math.max(12, size * 1.4 + 1);
    if (avoid && px > avoid.minX - m && px < avoid.maxX + m && y > avoid.minY - m && y < avoid.maxY + m) continue;
    const spin = Math.sin(t * 2.3 + i * 1.7);
    ctx.fillStyle = `rgba(${rgb},0.82)`;
    ctx.beginPath();
    ctx.ellipse(px, y, size * 1.4, Math.max(0.4, size * 0.7 * Math.abs(spin)), spin, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Structure layer: the old-town facade details of the reference —
 *  cornice bands every few floors, small balcony rails, and wall lamps that
 *  throw a pool of yellow light on the stucco. Everything sits in the gaps
 *  between window rows (never over a pane), and lamps go only on buildings
 *  that do not carry the message. */
export function paintPaintedFacades(
  s: any,
  seed: number,
  buildings: readonly { id: string; isDisplay: boolean; windowWidth?: number; windows: readonly { row: number; col: number }[] }[],
  rects: Map<string, { x: number; top: number; w: number; h: number }>,
  win: Map<string, { x: number; y: number; w: number; h: number }>,
  H: number,
  horizon: number,
): void {
  const unit = Math.max(1, H / 720);
  const lamps: [number, number, number][] = [];
  for (const b of buildings) {
    const r = rects.get(b.id);
    if (!r || r.w < 6) continue;
    const rand = mulberry32(`${seed}|painted-facade|${b.id}`);
    // one representative pane per row, ordered top to bottom
    const rows = new Map<number, { y: number; h: number }>();
    for (const w of b.windows) {
      const g = win.get(`${b.id}:${w.row}:${w.col}`);
      if (g && !rows.has(w.row)) rows.set(w.row, { y: g.y, h: g.h });
    }
    const ordered = [...rows.values()].sort((a, c) => a.y - c.y);
    const every = bayCells(3 + Math.floor(rand() * 2), b.windowWidth ?? WIN_W);
    // U18d: balconies keep their density per wall area on finer panes.
    const railShare = 0.07 * ((b.windowWidth ?? WIN_W) / WIN_W) ** 2;
    for (let i = 0; i + 1 < ordered.length; i++) {
      const bottom = ordered[i]!.y + ordered[i]!.h, next = ordered[i + 1]!.y;
      const gap = next - bottom;
      if (gap < 1.2) continue;
      if ((i + 1) % every === 0) {
        const band = Math.max(0.8, gap * 0.55);
        s.fillStyle = "rgba(178,222,220,0.20)";
        s.fillRect(r.x, bottom + (gap - band) / 2, r.w, band * 0.6);
        s.fillStyle = "rgba(4,20,28,0.30)";
        s.fillRect(r.x, bottom + (gap - band) / 2 + band * 0.6, r.w, band * 0.4);
      }
    }
    // balcony rails under a few panes
    for (const w of b.windows) {
      if (rand() > railShare) continue;
      const g = win.get(`${b.id}:${w.row}:${w.col}`);
      if (!g) continue;
      const rail = Math.max(0.6, g.h * 0.12);
      s.fillStyle = "rgba(6,22,30,0.55)";
      s.fillRect(g.x - g.w * 0.12, g.y + g.h + rail * 0.4, g.w * 1.24, rail * 0.5);
      for (let k = 0; k <= 3; k++) s.fillRect(g.x - g.w * 0.12 + (g.w * 1.24 - rail * 0.3) * k / 3, g.y + g.h + rail * 0.4, Math.max(0.4, rail * 0.3), rail * 1.1);
    }
    // a wall lamp near the foot of a neighbouring (non-message) building
    if (!b.isDisplay && ordered.length > 1 && rand() < 0.7) {
      const lowest = ordered[ordered.length - 1]!;
      const above = ordered[ordered.length - 2]!;
      const y = (above.y + above.h + lowest.y) / 2;
      if (y < horizon - H * 0.01) lamps.push([r.x + r.w * (0.25 + rand() * 0.5), y, r.w]);
    }
  }
  if (!lamps.length || typeof s.globalCompositeOperation !== "string") return;
  s.save();
  s.globalCompositeOperation = "source-atop"; // light the stucco, not the sky
  for (const [x, y, w] of lamps) {
    const rad = Math.min(H * 0.11, Math.max(H * 0.07, w * 0.8));
    const g = s.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, "rgba(255,224,128,0.78)");
    g.addColorStop(0.25, "rgba(244,198,104,0.40)");
    g.addColorStop(1, "rgba(240,190,96,0)");
    s.fillStyle = g;
    s.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  s.restore();
  for (const [x, y] of lamps) {
    s.fillStyle = "rgba(8,18,22,0.85)";
    s.fillRect(x - 0.6 * unit, y - 3.2 * unit, 1.2 * unit, 3 * unit);
    s.fillStyle = "rgba(255,232,150,0.95)";
    s.fillRect(x - 1.1 * unit, y - 0.4 * unit, 2.2 * unit, 2.6 * unit);
  }
}

/** Foreground: café tables and chairs on the square, in small groups
 *  beside the message, each group in a pool of warm light. */
export function paintCafe(c: any, seed: number, W: number, H: number, shoreTop: number, clear: { min: number; max: number }, fill: string): void {
  const rand = mulberry32(`${seed}|painted-cafe|${Math.round((W / H) * 100)}`);
  const s = H / 400;
  const tableH = 12 * s, tableW = 17 * s, chairH = 15 * s, leg = Math.max(0.8, 1.1 * s);
  const spots: number[] = [];
  for (const [lo, hi] of [[0, clear.min], [clear.max, W]] as const) {
    const space = hi - lo;
    if (space < 60 * s) continue;
    const n = Math.min(2, Math.floor(space / (70 * s)));
    for (let i = 0; i < n; i++) spots.push(lo + space * (i + 0.3 + rand() * 0.4) / n);
  }
  for (const x of spots) {
    const pool = c.createRadialGradient(x, shoreTop, 0, x, shoreTop, 46 * s);
    pool.addColorStop(0, "rgba(246,190,100,0.20)");
    pool.addColorStop(1, "rgba(246,190,100,0)");
    c.fillStyle = pool;
    c.fillRect(x - 46 * s, shoreTop - 46 * s, 92 * s, 50 * s);
  }
  c.fillStyle = fill;
  for (const x of spots) {
    const base = shoreTop + 1;
    // round table: top, stem, foot
    c.beginPath();
    c.ellipse(x, base - tableH, tableW / 2, Math.max(leg, 1.6 * s), 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(x - leg / 2, base - tableH, leg, tableH);
    c.fillRect(x - tableW * 0.28, base - leg, tableW * 0.56, leg);
    // a bistro chair on each side, facing the table
    for (const side of [-1, 1]) {
      const cx = x + side * (tableW * 0.5 + 5 * s);
      const back = cx + side * 3.5 * s;
      c.fillRect(back - leg / 2, base - chairH, leg, chairH);
      c.fillRect(Math.min(cx, back) - 0.5 * s, base - chairH * 0.55, 4.5 * s, leg);
      c.fillRect(cx - side * 0.5 * s - leg / 2, base - chairH * 0.55, leg, chairH * 0.55);
    }
  }
}
