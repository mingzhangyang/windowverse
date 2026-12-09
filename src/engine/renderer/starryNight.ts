// Starry Night (星月夜): an homage to Van Gogh's swirling night skies.
// Like Painted Night (paintedNight.ts) this is decoration only:
//
//  * the sky — short parallel dashes that follow a seeded swirl field,
//    two great spirals, haloed stars and a crescent moon — and the hills
//    and the river's broken surface are baked into the static layer, i.e.
//    behind the city and under every lit window;
//  * the per-frame star pulse is drawn right after the static layer, so the
//    city covers it exactly as it covers the sky;
//  * the cypress stands in the foreground beside the message, clipped to
//    the plan's keep-clear span plus a parallax margin.
//
// All randomness is seeded; the pulse is closed-form in time (seekable).

import { mulberry32 } from "../city/city";
import { dab, pick } from "./paintedNight";
import { createCanvas } from "./canvasFactory";

export const STARRY_THEME = "starry-night";

const BLUES = ["28,58,140", "40,82,170", "22,44,112", "64,110,190", "18,36,92", "52,96,176"];
const PALE = ["150,186,226", "196,216,236", "120,164,214", "222,232,214"];
const GOLDS = ["255,226,96", "250,206,72", "255,240,150", "236,184,60"];
const GREENS = ["20,40,30", "28,56,38", "14,26,22", "40,70,46", "24,34,52"];

interface Vortex { x: number; y: number; r: number; dir: 1 | -1 }
export interface StarryStar { x: number; y: number; r: number; phase: number }
export interface StarrySky { vortices: Vortex[]; stars: StarryStar[]; moon: { x: number; y: number; r: number } }

/** The sky's composition for one (seed, size): spirals across the upper
 *  middle, a crescent moon high on one side, and 9–12 haloed stars. */
export function planStarrySky(seed: number, W: number, H: number, horizon: number): StarrySky {
  const rand = mulberry32(`${seed}|starry-sky|${Math.round((W / H) * 100)}`);
  const moonLeft = rand() < 0.3;
  const size = Math.min(W, H);
  const moon = { x: W * (moonLeft ? 0.12 + rand() * 0.08 : 0.8 + rand() * 0.08), y: horizon * (0.14 + rand() * 0.08), r: size * 0.07 };
  const vortices: Vortex[] = [
    { x: W * (0.38 + rand() * 0.12), y: horizon * (0.38 + rand() * 0.1), r: Math.min(W, H) * (0.16 + rand() * 0.04), dir: 1 },
    { x: W * (0.55 + rand() * 0.12), y: horizon * (0.28 + rand() * 0.1), r: Math.min(W, H) * (0.10 + rand() * 0.03), dir: -1 },
  ];
  const stars: StarryStar[] = [];
  // fewer stars on a narrow (portrait) sky, so each keeps its own halo
  const n = Math.round((5 + rand() * 2) * Math.min(1.6, Math.max(0.75, W / H)));
  for (let tries = 0; stars.length < n && tries < 400; tries++) {
    const x = W * (0.04 + rand() * 0.92), y = horizon * (0.06 + rand() * 0.6);
    const r = size * (0.018 + rand() * 0.026);
    if (Math.hypot(x - moon.x, y - moon.y) < moon.r * 3.2) continue;
    if (stars.some((s) => Math.hypot(x - s.x, y - s.y) < (r + s.r) * 2.6)) continue;
    stars.push({ x, y, r, phase: rand() * Math.PI * 2 });
  }
  return { vortices, stars, moon };
}

/** Flow direction at a point: a westerly wind bent around each vortex. */
function swirl(x: number, y: number, sky: StarrySky, H: number, lights: readonly { x: number; y: number; r: number }[]): number {
  let vx = 1, vy = Math.sin(x / H * 5.2 + y / H * 2.1) * 0.35;
  for (const v of sky.vortices) {
    const dx = x - v.x, dy = y - v.y, d = Math.hypot(dx, dy) + 1e-6;
    const k = Math.exp(-((d / (v.r * 1.15)) ** 2)) * 3.2;
    // tangential, slightly inward: the strokes coil toward the eye
    vx += (-dy / d * v.dir - dx / d * 0.18) * k;
    vy += (dx / d * v.dir - dy / d * 0.18) * k;
  }
  for (const s of lights) {
    const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy) + 1e-6;
    const k = Math.exp(-((d / (s.r * 3.2)) ** 2)) * 4;
    vx += -dy / d * k;
    vy += dx / d * k;
  }
  return Math.atan2(vy, vx);
}

/** Static layer, after the sky gradient and before the distant skyline. */
export function paintStarrySky(s: any, seed: number, W: number, H: number, horizon: number, sky: StarrySky): void {
  const rand = mulberry32(`${seed}|starry-strokes`);
  const unit = Math.max(1, H / 720);
  s.save();
  s.lineCap = "round";
  // 1. the whole sky in short parallel dashes following the swirl
  const count = Math.round((W * horizon) / (36 * unit * unit));
  const lights = [...sky.stars, sky.moon];
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * horizon;
    let rgb = pick(rand, BLUES), alpha = 0.32 + rand() * 0.3;
    // the spirals read through pale banding around their eyes
    for (const v of sky.vortices) {
      const d = Math.hypot(x - v.x, y - v.y) / v.r;
      if (d < 1.25 && Math.sin(d * 9.5 - Math.atan2(y - v.y, x - v.x) * v.dir) > 0.2 && rand() < 0.85) {
        rgb = pick(rand, PALE); alpha = 0.35 + rand() * 0.3;
      }
    }
    // light near the stars and moon turns warm
    for (const st of lights) {
      const d = Math.hypot(x - st.x, y - st.y) / st.r;
      if (d < 3.4 && rand() < 0.8) { rgb = d < 2.2 ? pick(rand, GOLDS) : pick(rand, PALE); alpha = 0.4 + rand() * 0.35; }
    }
    // the band just above the hills stays pale, like the horizon glow
    if (y > horizon * 0.72 && rand() < 0.35) rgb = pick(rand, PALE);
    dab(s, x, y, (8 + rand() * 8) * unit, (2.6 + rand() * 2) * unit, swirl(x, y, sky, H, lights), rgb, alpha);
  }
  // 2. stars: a ring halo of tangential dashes and a bright core
  for (const st of [...sky.stars]) paintStar(s, st.x, st.y, st.r, rand, unit);
  // 3. the crescent moon in its own big halo
  const m = sky.moon;
  for (let ring = 3; ring >= 1; ring--) {
    const rr = m.r * (1 + ring * 0.7);
    const steps = Math.round(rr * 0.9 / unit);
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2 + rand() * 0.1;
      dab(s, m.x + Math.cos(a) * rr, m.y + Math.sin(a) * rr, (6 + rand() * 4) * unit, (2.4 + rand()) * unit,
        a + Math.PI / 2, ring === 1 ? pick(rand, GOLDS) : pick(rand, ["236,200,90", "200,200,140", "150,186,226"]), 0.55 - ring * 0.1);
    }
  }
  // The crescent is cut out of a gold disc on its own small canvas, so the
  // swirling sky shows through the dark side instead of a flat patch.
  const size = Math.ceil(m.r * 2.4);
  const cc = createCanvas(size, size);
  const c = cc.getContext("2d");
  const o = size / 2;
  const g = c.createRadialGradient(o - m.r * 0.3, o + m.r * 0.2, 0, o, o, m.r);
  g.addColorStop(0, "rgba(255,236,130,1)");
  g.addColorStop(1, "rgba(244,176,48,1)");
  c.fillStyle = g;
  c.beginPath();
  c.arc(o, o, m.r, 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = "destination-out";
  c.beginPath();
  c.arc(o + m.r * 0.46, o - m.r * 0.26, m.r * 0.9, 0, Math.PI * 2);
  c.fill();
  s.drawImage(cc, m.x - o, m.y - o);
  s.restore();
}

function paintStar(s: any, x: number, y: number, r: number, rand: () => number, unit: number): void {
  for (let ring = 2; ring >= 1; ring--) {
    const rr = r * (0.9 + ring * 0.75);
    const steps = Math.max(8, Math.round(rr * 1.1 / unit));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2 + rand() * 0.15;
      dab(s, x + Math.cos(a) * rr, y + Math.sin(a) * rr, (4 + rand() * 4) * unit, (2 + rand()) * unit,
        a + Math.PI / 2, ring === 1 ? pick(rand, GOLDS) : pick(rand, PALE), 0.6 - ring * 0.12);
    }
  }
  const g = s.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, "rgba(255,252,220,1)");
  g.addColorStop(0.45, "rgba(255,228,110,0.95)");
  g.addColorStop(1, "rgba(255,210,80,0)");
  s.fillStyle = g;
  s.beginPath();
  s.arc(x, y, r, 0, Math.PI * 2);
  s.fill();
}

/** Static layer: rolling blue hills along the horizon, in curved strokes. */
export function paintStarryHills(s: any, seed: number, W: number, H: number, horizon: number): void {
  const rand = mulberry32(`${seed}|starry-hills`);
  const unit = Math.max(1, H / 720);
  const ph = rand() * 10;
  const ridge = (x: number) => horizon - H * (0.07 + 0.045 * Math.sin(x / W * 5.1 + ph) + 0.02 * Math.sin(x / W * 13.3 + ph * 2));
  s.save();
  s.fillStyle = "rgb(22,40,96)";
  s.beginPath();
  s.moveTo(0, horizon);
  for (let x = 0; x <= W; x += Math.max(2, W / 120)) s.lineTo(x, ridge(x));
  s.lineTo(W, horizon);
  s.closePath();
  s.fill();
  s.clip();
  s.lineCap = "round";
  const count = Math.round(W * H * 0.12 / (18 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = horizon - rand() * H * 0.13;
    const slope = Math.atan2(ridge(x + 4) - ridge(x - 4), 8);
    dab(s, x, y, (8 + rand() * 8) * unit, (2 + rand() * 1.6) * unit, slope + (rand() - 0.5) * 0.3,
      pick(rand, ["40,70,140", "30,56,120", "60,96,160", "24,44,100", "70,110,150"]), 0.45 + rand() * 0.3);
  }
  s.restore();
}

/** Static layer, over the water base: the river's surface in horizontal
 *  dashes, brighter where the horizon glow falls on it. */
export function paintStarryWater(s: any, seed: number, W: number, H: number, horizon: number): void {
  const rand = mulberry32(`${seed}|starry-water`);
  const unit = Math.max(1, H / 720);
  s.save();
  s.lineCap = "round";
  const depth = H - horizon;
  const count = Math.round(W * depth / (30 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, t = rand(), y = horizon + t * depth;
    dab(s, x, y, (6 + t * 12 + rand() * 6) * unit, (1.4 + t * 2) * unit, (rand() - 0.5) * 0.12,
      rand() < 0.2 ? pick(rand, PALE) : pick(rand, BLUES), 0.18 + rand() * 0.2);
  }
  s.restore();
}

/** Structure layer: walls in short blue dashes ("source-atop" keeps them on
 *  the bodies), under every lit window. */
export function paintStarryWalls(s: any, seed: number, W: number, H: number, horizon: number): void {
  if (typeof s.globalCompositeOperation !== "string") return;
  const rand = mulberry32(`${seed}|starry-walls`);
  const unit = Math.max(1, H / 720);
  s.save();
  s.globalCompositeOperation = "source-atop";
  s.lineCap = "round";
  const count = Math.round((W * horizon) / (60 * unit * unit));
  for (let i = 0; i < count; i++) {
    const x = rand() * W, y = rand() * horizon;
    dab(s, x, y, (4 + rand() * 5) * unit, (1.6 + rand() * 1.6) * unit, (rand() < 0.5 ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.4,
      pick(rand, ["30,52,110", "44,70,130", "20,36,84", "60,84,140"]), 0.08 + rand() * 0.1);
  }
  s.restore();
}

/** Per frame, right after the static layer: each star breathes — a soft
 *  glow and an outer ring that swell and fade on their own slow phase. */
export function drawStarPulse(ctx: any, sky: StarrySky, timeMs: number): void {
  const t = timeMs / 1000;
  for (const st of sky.stars) {
    const k = 0.5 + 0.5 * Math.sin(t * 1.3 + st.phase);
    const rr = st.r * (2.4 + k * 0.6);
    const g = ctx.createRadialGradient(st.x, st.y, st.r * 0.6, st.x, st.y, rr);
    g.addColorStop(0, `rgba(255,236,140,${(0.10 + 0.16 * k).toFixed(3)})`);
    g.addColorStop(1, "rgba(255,236,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(st.x - rr, st.y - rr, rr * 2, rr * 2);
  }
}

export interface CypressPlan { x: number; base: number; height: number; width: number; clear: { min: number; max: number } }

/** One cypress on the side with more room, rising most of the frame. */
export function planCypress(seed: number, W: number, H: number, shoreTop: number, keepClear: { min: number; max: number }): CypressPlan | null {
  const rand = mulberry32(`${seed}|starry-cypress|${Math.round((W / H) * 100)}`);
  const margin = H * 0.05;
  const clear = { min: keepClear.min - margin, max: keepClear.max + margin };
  const left = clear.min, right = W - clear.max;
  const space = Math.max(left, right);
  if (space < H * 0.06) return null;
  const width = Math.min(H * 0.14, space * 0.9);
  const fromLeft = left >= right;
  const x = fromLeft ? Math.min(left - width * 0.55, left * (0.35 + rand() * 0.2)) : W - Math.min(right - width * 0.55, right * (0.35 + rand() * 0.2));
  return { x, base: shoreTop + H * 0.01, height: H * (0.62 + rand() * 0.16), width, clear };
}

/** The cypress: a dark flame of curling vertical strokes. */
export function paintCypress(c: any, seed: number, plan: CypressPlan, W: number, H: number, ext: number): void {
  const rand = mulberry32(`${seed}|starry-cypress-paint`);
  const unit = Math.max(1, H / 720);
  const { x, base, height, width } = plan;
  const half = (t: number) => width * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.04)), 0.75) * (1 - t * 0.35);
  const sway = (t: number) => Math.sin(t * 7 + 1) * width * 0.08 * t;
  c.save();
  c.beginPath();
  c.rect(-ext, -H, plan.clear.min + ext, H * 3);
  c.rect(plan.clear.max, -H, W + ext - plan.clear.max, H * 3);
  c.clip();
  // silhouette
  c.fillStyle = "rgb(12,22,22)";
  c.beginPath();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, w = half(t) * (0.9 + 0.1 * Math.sin(t * 31));
    const px = x + sway(t) - w, py = base - t * height;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps, w = half(t) * (0.9 + 0.1 * Math.cos(t * 27));
    c.lineTo(x + sway(t) + w, base - t * height);
  }
  c.closePath();
  c.fill();
  // flame strokes, curling upward
  c.lineCap = "round";
  const count = Math.round(height * width / (22 * unit * unit));
  for (let i = 0; i < count; i++) {
    const t = rand(), w = half(t);
    const px = x + sway(t) + (rand() * 2 - 1) * w * 0.9, py = base - t * height;
    const angle = -Math.PI / 2 + (px - x) / Math.max(1, width) * 1.2 + Math.sin(t * 20 + i) * 0.25;
    dab(c, px, py, (8 + rand() * 10) * unit, (2 + rand() * 2) * unit, angle, pick(rand, GREENS), 0.55 + rand() * 0.35);
  }
  c.restore();
}

/** Structure layer: a church spire over one small neighbouring building,
 *  only where it cannot reach a tower that carries the message. */
export function paintSpire(
  s: any,
  buildings: readonly { id: string; isDisplay: boolean }[],
  rects: Map<string, { x: number; top: number; w: number; h: number }>,
  W: number, H: number,
): void {
  const display = buildings.filter((b) => b.isDisplay).map((b) => rects.get(b.id)!).filter(Boolean);
  let best: { x: number; top: number; w: number; h: number } | null = null;
  for (const b of buildings) {
    if (b.isDisplay) continue;
    const r = rects.get(b.id);
    if (!r || r.w < H * 0.02) continue;
    const spireTop = r.top - Math.min(H * 0.16, r.w * 2.4);
    const hits = display.some((d) => r.x + r.w > d.x && r.x < d.x + d.w && spireTop < d.top + d.h);
    if (hits || spireTop < H * 0.08) continue;
    if (!best || Math.abs(r.x + r.w / 2 - W * 0.3) < Math.abs(best.x + best.w / 2 - W * 0.3)) best = r;
  }
  if (!best) return;
  const r = best, cx = r.x + r.w / 2, rise = Math.min(H * 0.16, r.w * 2.4);
  s.fillStyle = "rgb(16,28,62)";
  s.beginPath();
  s.moveTo(r.x + r.w * 0.22, r.top);
  s.lineTo(cx, r.top - rise);
  s.lineTo(r.x + r.w * 0.78, r.top);
  s.closePath();
  s.fill();
  s.strokeStyle = "rgba(150,186,226,0.35)";
  s.lineWidth = Math.max(0.8, H * 0.0014);
  s.beginPath();
  s.moveTo(cx, r.top - rise);
  s.lineTo(r.x + r.w * 0.22, r.top);
  s.stroke();
}
