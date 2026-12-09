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

import { mulberry32 } from "../city/city";
import type { Bounds } from "./camera";

export const PAINTED_THEME = "painted-night";

/** Teal-to-turquoise dab colours for sky and walls, plus warm accents. */
const COOL_DABS = ["34,104,124", "48,128,146", "22,80,100", "64,148,160", "28,92,116", "82,160,166"];
const WARM_DABS = ["240,180,92", "226,150,70", "250,208,120"];
const LEAF_DABS = ["236,168,70", "214,132,52", "248,196,96", "196,110,44"];

type Rand = () => number;
const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length]!;

/** One short, slightly curved brush dab. */
function dab(c: any, x: number, y: number, len: number, wid: number, angle: number, rgb: string, alpha: number): void {
  const dx = Math.cos(angle) * len * 0.5, dy = Math.sin(angle) * len * 0.5;
  c.strokeStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
  c.lineWidth = wid;
  c.beginPath();
  c.moveTo(x - dx, y - dy);
  c.quadraticCurveTo(x + dy * 0.25, y - dx * 0.25, x + dx, y + dy);
  c.stroke();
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
  const count = Math.round((W * horizon) / (60 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * horizon;
    const depth = y / horizon; // brighter, looser strokes toward the horizon
    const rgb = pick(rand, COOL_DABS);
    dab(s, x, y, (4 + rand() * 6) * unit, (2.4 + rand() * 2.6) * unit, flow(x, y, H, phase),
      rgb, 0.05 + rand() * 0.08 + depth * 0.04);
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

/** Structure layer: brushwork on the building bodies only ("source-atop"
 *  keeps it inside what is already painted), under the lit windows. */
export function paintWallBrushwork(s: any, seed: number, W: number, H: number, horizon: number): void {
  if (typeof s.globalCompositeOperation !== "string") return;
  const rand = mulberry32(`${seed}|painted-walls`);
  const phase = rand() * Math.PI * 2;
  const unit = Math.max(1, H / 720);
  s.save();
  s.globalCompositeOperation = "source-atop";
  s.lineCap = "round";
  const count = Math.round((W * horizon) / (70 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * horizon;
    // walls are brushed mostly vertically, the street light warms the foot
    const angle = Math.PI / 2 + flow(x, y, H, phase) * 0.5;
    const nearFoot = y > horizon - H * 0.08 && rand() < 0.35;
    const rgb = nearFoot ? pick(rand, WARM_DABS) : pick(rand, COOL_DABS);
    dab(s, x, y, (4 + rand() * 6) * unit, (1.8 + rand() * 2.2) * unit, angle, rgb, 0.04 + rand() * 0.06);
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
    const rec = (x0: number, y0: number, len: number, angle: number, w: number, depth: number) => {
      const x1 = x0 + Math.cos(angle) * len, y1 = y0 + Math.sin(angle) * len;
      branches.push({ x0, y0, x1, y1, w });
      top = Math.min(top, y1);
      if (depth >= 5 || w < 0.5) {
        const n = 2 + Math.floor(rand() * 4);
        for (let i = 0; i < n; i++) {
          leaves.push([x1 + (rand() - 0.5) * len * 1.2, y1 + (rand() - 0.5) * len * 0.9,
            Math.max(0.8, H * (0.0016 + rand() * 0.0022)), pick(rand, LEAF_DABS)]);
        }
        return;
      }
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
  // the last leaves, lit by the street: small warm dabs at the twig tips
  for (const t of plan.trees) {
    for (const [x, y, r, rgb] of t.leaves) {
      c.fillStyle = `rgba(${rgb},0.78)`;
      c.beginPath();
      c.ellipse(x, y, r * 1.3, r * 0.8, (x + y) % 3, 0, Math.PI * 2);
      c.fill();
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
    if (avoid && px > avoid.minX - 12 && px < avoid.maxX + 12 && y > avoid.minY - 12 && y < avoid.maxY + 12) continue;
    const spin = Math.sin(t * 2.3 + i * 1.7);
    ctx.fillStyle = `rgba(${rgb},0.82)`;
    ctx.beginPath();
    ctx.ellipse(px, y, size * 1.4, Math.max(0.4, size * 0.7 * Math.abs(spin)), spin, 0, Math.PI * 2);
    ctx.fill();
  }
}
