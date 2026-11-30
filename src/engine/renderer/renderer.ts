import { hashSeed, type Building, type City } from "../city/city";
import type { MapResult } from "../mapping/mapper";
import { createCanvas, type CanvasLike } from "./canvasFactory";

// ---------------------------------------------------------------------------
// Frame computation — pure, testable/benchable without any canvas (§14).
// Text windows always outshine ambient windows: text brightness reaches the
// configured intensity (<=1) while ambient is scaled well below it.
// ---------------------------------------------------------------------------
export interface FrameWindow {
  brightness: number;
  color: string;
  isText: boolean;
}
export interface FrameResult {
  lit: Map<string, FrameWindow>;
  ambientCount: number;
  textCount: number;
  totalWindows: number;
  maxTextBrightness: number;
  maxAmbientBrightness: number;
}
function hash01(n: number): number {
  let x = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
}
/** Deterministic ambient state of one window at a moment in time:
 *  slow breathing flicker + occasional on/off toggling per period cycle. */
export function ambientBrightnessAt(
  baseBrightness: number,
  ambientSeed: number,
  periodSec: number,
  phase: number,
  timeMs: number,
): number {
  if (baseBrightness <= 0) return 0;
  const tSec = timeMs / 1000;
  const cycle = Math.floor(tSec / periodSec);
  const seedInt = Math.floor(ambientSeed * 1_000_000);
  const on = hash01(seedInt ^ Math.imul(cycle + 1, 2654435761)) > 0.25;
  if (!on) return 0;
  const breathe = 0.82 + 0.18 * Math.sin((tSec / periodSec) * Math.PI * 2 + phase);
  return baseBrightness * breathe;
}

export function computeFrame(
  city: City,
  mapped: MapResult,
  intensity: number,
  timeMs = 0,
  opts: { ambientScale?: number; textColor?: string } = {},
): FrameResult {
  const ambientScale = opts.ambientScale ?? 0.55;
  const textColor = opts.textColor ?? "#ffe9b0";
  const lit = new Map<string, FrameWindow>();
  let maxText = 0;
  for (const p of mapped.placements) {
    const b = p.brightness * intensity;
    if (b <= 0.01) continue;
    lit.set(`${p.buildingId}:${p.row}:${p.col}`, { brightness: b, color: textColor, isText: true });
    if (b > maxText) maxText = b;
  }
  let ambientCount = 0;
  let maxAmbient = 0;
  let total = 0;
  for (const b of city.buildings) {
    for (const win of b.windows) {
      total++;
      const key = `${b.id}:${win.row}:${win.col}`;
      if (lit.has(key)) continue; // text wins over ambient on the same window
      const v =
        ambientBrightnessAt(win.baseBrightness, win.ambientSeed, win.ambientPeriodSec, win.ambientPhase, timeMs) *
        ambientScale;
      if (v > 0.01) {
        lit.set(key, { brightness: v, color: win.color, isText: false });
        ambientCount++;
        if (v > maxAmbient) maxAmbient = v;
      }
    }
  }
  return {
    lit,
    ambientCount,
    textCount: mapped.placements.length,
    totalWindows: total,
    maxTextBrightness: maxText,
    maxAmbientBrightness: maxAmbient,
  };
}

// ---------------------------------------------------------------------------
// Canvas sizing (§14): DPR cap + total-pixel cap for high-DPR devices.
// ---------------------------------------------------------------------------
export function fitCanvasSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  dprCap = 2,
  maxPixels = 2_073_600,
): { width: number; height: number; scale: number } {
  let scale = Math.min(Math.max(1, devicePixelRatio), dprCap);
  const area = cssWidth * cssHeight;
  if (area > 0 && area * scale * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / area);
  }
  return {
    width: Math.max(1, Math.round(cssWidth * scale)),
    height: Math.max(1, Math.round(cssHeight * scale)),
    scale,
  };
}

// ---------------------------------------------------------------------------
// Adaptive quality (§14): sustained slow frames degrade glow/reflection/
// particles stepwise; sustained fast frames restore. Hysteresis via streaks.
// level 0 = high, 1 = medium, 2 = low.
// ---------------------------------------------------------------------------
export class QualityScaler {
  level: 0 | 1 | 2 = 0;
  private ema = 16;
  private slowStreak = 0;
  private fastStreak = 0;
  update(frameMs: number): 0 | 1 | 2 {
    this.ema = this.ema * 0.9 + frameMs * 0.1;
    if (this.ema > 22) {
      this.slowStreak++;
      this.fastStreak = 0;
    } else if (this.ema < 10) {
      this.fastStreak++;
      this.slowStreak = 0;
    } else {
      this.slowStreak = 0;
      this.fastStreak = 0;
    }
    if (this.slowStreak >= 20 && this.level < 2) {
      this.level = (this.level + 1) as 0 | 1 | 2;
      this.slowStreak = 0;
    } else if (this.fastStreak >= 120 && this.level > 0) {
      this.level = (this.level - 1) as 0 | 1 | 2;
      this.fastStreak = 0;
    }
    return this.level;
  }
  reset(): void {
    this.level = 0;
    this.ema = 16;
    this.slowStreak = 0;
    this.fastStreak = 0;
  }
}

// ---------------------------------------------------------------------------
// Layered renderer (§4.2). Parallax factors per layer; camera drift (slow
// zoom) is scaled by each layer's factor so nearer layers move more.
//   1 sky+celestial (static cache)   2 far skyline (static cache)
//   3 mid buildings (structure)      4 display buildings (structure+windows)
//   5 foreground silhouettes         6 water + reflection
//   7 atmosphere (haze/particles)    8 post glow
// ---------------------------------------------------------------------------
export const PARALLAX = { sky: 0.05, far: 0.15, mid: 0.6, display: 0.6, foreground: 1.15, water: 0.6 } as const;

export function staticCacheKey(seed: number, w: number, h: number, theme: string): string {
  return `static|${seed}|${w}x${h}|${theme}`;
}
export function structureCacheKey(city: City, w: number, h: number, theme: string): string {
  return `struct|${city.seed}|${city.layout}|${city.worldWidth}x${city.worldHeight}|${city.buildings.length}|${w}x${h}|${theme}`;
}

export function makeGlowSprite(size = 64, color = "#ffd98a"): CanvasLike {
  const c = createCanvas(size, size);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.35, "rgba(255,190,90,0.5)");
  g.addColorStop(1, "rgba(255,180,80,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

const MATERIAL_FILL: Record<Building["material"], [string, string]> = {
  glass: ["#1b2f4d", "#0c1729"],
  concrete: ["#232936", "#141926"],
  metal: ["#1a2438", "#0e1626"],
};

interface ScreenWin { x: number; y: number; w: number; h: number }
interface SceneGeom {
  scaleX: number;
  scaleY: number;
  horizon: number;
  winGeom: Map<string, ScreenWin>;
  buildingRects: Map<string, { x: number; top: number; w: number; h: number }>;
}

export class CanvasRenderer {
  private staticCache: CanvasLike | null = null;
  private staticKey = "";
  private structureCache: CanvasLike | null = null;
  private structureKey = "";
  private glow: CanvasLike;
  private geom: SceneGeom | null = null;
  stats = { staticBuilds: 0, structureBuilds: 0, framesDrawn: 0 };

  constructor(private canvas: CanvasLike) {
    this.glow = makeGlowSprite();
  }

  resize(w: number, h: number): void {
    this.canvas.width = w;
    this.canvas.height = h;
    this.staticCache = null;
    this.structureCache = null;
    this.staticKey = "";
    this.structureKey = "";
    this.geom = null;
  }

  /** Build/refresh cached layers for a city. Safe to call every frame —
   *  caches are keyed and only rebuilt when seed/size/theme/city change. */
  setScene(city: City, theme = "midnight-gold"): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (!W || !H) return;
    const sKey = staticCacheKey(city.seed, W, H, theme);
    if (this.staticKey !== sKey) {
      this.staticCache = this.buildStaticLayer(city, W, H);
      this.staticKey = sKey;
      this.stats.staticBuilds++;
    }
    const gKey = structureCacheKey(city, W, H, theme);
    if (this.structureKey !== gKey) {
      this.geom = this.computeGeom(city, W, H);
      this.structureCache = this.buildStructureLayer(city, this.geom, W, H);
      this.structureKey = gKey;
      this.stats.structureBuilds++;
    }
  }

  private computeGeom(city: City, W: number, H: number): SceneGeom {
    const horizon = H * 0.78;
    const scaleX = W / city.worldWidth;
    const scaleY = (H * 0.74) / city.worldHeight;
    const winGeom = new Map<string, ScreenWin>();
    const buildingRects = new Map<string, { x: number; top: number; w: number; h: number }>();
    for (const b of city.buildings) {
      const bx = b.x * scaleX;
      const bw = b.width * scaleX;
      const bh = b.height * scaleY;
      const top = horizon - bh;
      buildingRects.set(b.id, { x: bx, top, w: bw, h: bh });
      for (const win of b.windows) {
        winGeom.set(`${b.id}:${win.row}:${win.col}`, {
          x: bx + win.x * scaleX,
          y: top + win.y * scaleY,
          w: Math.max(1, win.width * scaleX),
          h: Math.max(1, win.height * scaleY),
        });
      }
    }
    return { scaleX, scaleY, horizon, winGeom, buildingRects };
  }

  private buildStaticLayer(city: City, W: number, H: number): CanvasLike {
    const sc = createCanvas(W, H);
    const s = sc.getContext("2d");
    const horizon = H * 0.78;
    // Layer 1: sky + celestial
    const grad = s.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#04081a");
    grad.addColorStop(0.55, "#0a1834");
    grad.addColorStop(0.78, "#12244a");
    grad.addColorStop(1, "#081426");
    s.fillStyle = grad;
    s.fillRect(0, 0, W, H);
    // stars (seeded, deterministic)
    let a = (city.seed * 2654435761) >>> 0;
    const rnd = () => {
      a = (Math.imul(a ^ (a >>> 15), 2246822519) ^ (a >>> 13)) >>> 0;
      return a / 4294967296;
    };
    s.fillStyle = "#dfe8ff";
    for (let i = 0; i < 130; i++) {
      const sx = rnd() * W;
      const sy = rnd() * horizon * 0.7;
      s.globalAlpha = 0.25 + rnd() * 0.6;
      const r = rnd() < 0.12 ? 1.6 : 1;
      s.fillRect(sx, sy, r, r);
    }
    s.globalAlpha = 1;
    // moon + halo
    const mx = W * 0.82;
    const my = H * 0.14;
    const halo = s.createRadialGradient(mx, my, 4, mx, my, 90);
    halo.addColorStop(0, "rgba(245,238,218,0.35)");
    halo.addColorStop(1, "rgba(245,238,218,0)");
    s.fillStyle = halo;
    s.fillRect(mx - 90, my - 90, 180, 180);
    s.fillStyle = "#f5eeda";
    s.beginPath();
    s.arc(mx, my, Math.max(10, H * 0.03), 0, Math.PI * 2);
    s.fill();
    s.fillStyle = "rgba(190,180,150,0.35)";
    s.beginPath();
    s.arc(mx - 8, my - 4, Math.max(3, H * 0.008), 0, Math.PI * 2);
    s.fill();
    // Layer 2: far skyline silhouette
    s.fillStyle = "rgba(8,14,30,0.85)";
    const skylineSeed = hashSeed(city.seed);
    let fx = -10;
    let i = 0;
    while (fx < W + 20) {
      const bw = 26 + ((i * 53 + skylineSeed) % 44);
      const bh = 40 + ((i * 37 + skylineSeed * 3) % 85);
      s.fillRect(fx, horizon - bh, bw, bh);
      if ((i + skylineSeed) % 5 === 0) s.fillRect(fx + bw / 2 - 1, horizon - bh - 12, 2, 12);
      fx += bw + 4 + ((i * 29) % 12); // at least 30 pixels forward
      i++;
    }
    // Layer 7 (static part): horizon haze / light pollution
    const haze = s.createLinearGradient(0, horizon - 60, 0, horizon + 30);
    haze.addColorStop(0, "rgba(255,190,110,0)");
    haze.addColorStop(0.7, "rgba(255,190,110,0.10)");
    haze.addColorStop(1, "rgba(255,190,110,0)");
    s.fillStyle = haze;
    s.fillRect(0, horizon - 60, W, 90);
    // water base (layer 6 base; reflections are drawn per frame)
    const water = s.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, "#0a1c38");
    water.addColorStop(1, "#050d1e");
    s.fillStyle = water;
    s.fillRect(0, horizon, W, H - horizon);
    return sc;
  }

  private buildStructureLayer(city: City, geom: SceneGeom, W: number, H: number): CanvasLike {
    const sc = createCanvas(W, H);
    const s = sc.getContext("2d");
    const { scaleY, horizon } = geom;
    for (const b of city.buildings) {
      const rect = geom.buildingRects.get(b.id)!;
      const { x: bx, top, w: bw, h: bh } = rect;
      const [cTop, cBot] = MATERIAL_FILL[b.material];
      // side face (pseudo-depth shading, §8.2)
      const sideW = Math.min(14, Math.max(3, b.depth * 16));
      s.fillStyle = "rgba(0,0,0,0.45)";
      s.beginPath();
      s.moveTo(bx + bw, top + sideW * 0.5);
      s.lineTo(bx + bw + sideW, top);
      s.lineTo(bx + bw + sideW, horizon);
      s.lineTo(bx + bw, horizon);
      s.closePath();
      s.fill();
      // stepped silhouette: narrower tiers near the top
      if (b.roof === "stepped" || b.type === "stepped") {
        s.fillStyle = cBot;
        s.fillRect(bx, top, bw, bh);
        const g2 = s.createLinearGradient(0, top, 0, top + bh);
        g2.addColorStop(0, cTop);
        g2.addColorStop(1, cBot);
        s.fillStyle = g2;
        s.fillRect(bx + bw * 0.14, top - bh * 0.1, bw * 0.72, bh * 0.12);
        s.fillRect(bx + bw * 0.3, top - bh * 0.17, bw * 0.4, bh * 0.09);
      } else {
        const g = s.createLinearGradient(0, top, 0, top + bh);
        g.addColorStop(0, cTop);
        g.addColorStop(1, cBot);
        s.fillStyle = g;
        s.fillRect(bx, top, bw, bh);
      }
      // roof treatments
      s.fillStyle = "rgba(220,230,255,0.20)";
      if (b.roof === "crown") {
        s.beginPath();
        s.moveTo(bx, top);
        s.lineTo(bx + bw / 2, top - 10 * scaleY - 4);
        s.lineTo(bx + bw, top);
        s.closePath();
        s.fill();
      } else if (b.roof === "spire") {
        s.fillRect(bx + bw / 2 - 1, top - b.antennaHeight * scaleY, 2, b.antennaHeight * scaleY);
      } else if (b.roof === "antenna") {
        s.fillStyle = "rgba(200,210,230,0.55)";
        s.fillRect(bx + bw / 2 - 0.75, top - b.antennaHeight * scaleY, 1.5, b.antennaHeight * scaleY);
        s.fillRect(bx + bw / 2 - 5, top - b.antennaHeight * scaleY * 0.6, 10, 1);
      } else {
        s.fillRect(bx, top, bw, 1.5); // flat roof outline
      }
      // facade grid + unlit window glass (§8.2) — lit windows are per-frame
      for (const win of b.windows) {
        const g = geom.winGeom.get(`${b.id}:${win.row}:${win.col}`)!;
        s.fillStyle = "rgba(140,170,220,0.10)";
        s.fillRect(g.x, g.y, g.w, g.h);
      }
      if (b.facade === "curtain-glass") {
        s.fillStyle = "rgba(160,200,255,0.07)";
        for (let c = 0; c <= b.windowCols; c += 3) {
          const gx = bx + (4 + c * (b.windowWidth + b.windowGapX)) * geom.scaleX;
          s.fillRect(gx, top, 1, bh);
        }
      } else if (b.facade === "banded") {
        s.fillStyle = "rgba(220,230,255,0.06)";
        for (let r = 0; r <= b.windowRows; r += 4) {
          const gy = top + (5 + r * (b.windowHeight + b.windowGapY)) * scaleY;
          s.fillRect(bx, gy, bw, 1);
        }
      }
      // ground shadow line
      s.fillStyle = "rgba(0,0,0,0.35)";
      s.fillRect(bx - 2, horizon - 1, bw + sideW + 4, 2);
    }
    return sc;
  }

  private applyZoom(ctx: any, factor: number, zoom: number, W: number, horizon: number): void {
    const s = 1 + (zoom - 1) * factor;
    ctx.translate(W / 2, horizon);
    ctx.scale(s, s);
    ctx.translate(-W / 2, -horizon);
  }

  renderFrame(
    city: City,
    frame: FrameResult,
    opts: { timeMs?: number; quality?: 0 | 1 | 2; zoom?: number } = {},
  ): void {
    const timeMs = opts.timeMs ?? 0;
    const quality = opts.quality ?? 0;
    const zoom = opts.zoom ?? 1;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (!W || !H) return;
    this.setScene(city);
    const geom = this.geom!;
    const horizon = geom.horizon;
    // layers 1+2 (static)
    if (this.staticCache) ctx.drawImage(this.staticCache, 0, 0);
    // layers 3+4: structure + windows, with display parallax
    ctx.save();
    this.applyZoom(ctx, PARALLAX.display, zoom, W, horizon);
    if (this.structureCache) ctx.drawImage(this.structureCache, 0, 0);
    this.drawLitWindows(ctx, city, frame, geom, quality, false);
    this.drawAviationLights(ctx, city, geom, timeMs);
    ctx.restore();
    // layer 6: water reflection — same lit map, mirrored + squashed + faded
    if (quality < 2) {
      ctx.save();
      ctx.globalAlpha = quality === 0 ? 0.5 : 0.32;
      this.applyZoom(ctx, PARALLAX.water, zoom, W, horizon);
      if (this.structureCache) {
        // mirror around the horizon with 0.55 vertical squash:
        // y -> horizon*1.55 - 0.55*y  (horizon maps to itself)
        ctx.save();
        ctx.globalAlpha *= 0.5;
        ctx.translate(0, horizon * 1.55);
        ctx.scale(1, -0.55);
        ctx.drawImage(this.structureCache, 0, 0);
        ctx.restore();
      }
      this.drawLitWindows(ctx, city, frame, geom, quality, true, timeMs);
      ctx.restore();
      // ripple shimmer lines
      ctx.fillStyle = "rgba(140,180,255,0.05)";
      for (let i = 0; i < 5; i++) {
        const ry = horizon + 8 + i * ((H - horizon) / 5) + Math.sin(timeMs / 900 + i * 1.7) * 1.5;
        ctx.fillRect(0, ry, W, 1);
      }
    }
    // layer 5: foreground silhouettes (nearest — strongest parallax)
    ctx.save();
    this.applyZoom(ctx, PARALLAX.foreground, zoom, W, horizon);
    ctx.fillStyle = "rgba(3,6,14,0.92)";
    for (const f of city.foreground) {
      const fx = f.x * geom.scaleX;
      const fw = f.width * geom.scaleX;
      const fh = f.height * geom.scaleY;
      ctx.fillRect(fx, horizon - fh + 6, fw, fh + (H - horizon));
    }
    // street lights
    ctx.fillStyle = "rgba(255,200,120,0.8)";
    for (let i = 0; i < city.foreground.length; i++) {
      const f = city.foreground[i]!;
      const lx = (f.x + f.width * 0.5) * geom.scaleX;
      ctx.fillRect(lx, horizon - 3, 2, 2);
    }
    ctx.restore();
    // layer 7 (dynamic): drifting atmosphere motes at high quality
    if (quality === 0) {
      ctx.fillStyle = "rgba(200,220,255,0.16)";
      for (let i = 0; i < 22; i++) {
        const px = ((i * 173 + Math.floor(timeMs / 60) * (1 + (i % 3))) % (W + 40)) - 20;
        const py = (i * 89) % Math.floor(horizon * 0.85) + Math.sin(timeMs / 1400 + i) * 3;
        ctx.fillRect(px, py, 1.6, 1.6);
      }
    }
    // layer 8: post glow behind the display facade
    if (quality === 0) {
      const disp = city.buildings.filter((b) => b.isDisplay);
      if (disp.length) {
        const first = geom.buildingRects.get(disp[0]!.id)!;
        const last = geom.buildingRects.get(disp[disp.length - 1]!.id)!;
        const cx = (first.x + last.x + last.w) / 2;
        const cy = horizon - (first.h + last.h) / 4;
        const r = Math.max(last.x + last.w - first.x, 200) * 0.75;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, "rgba(255,200,110,0.10)");
        g.addColorStop(1, "rgba(255,200,110,0)");
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
    this.stats.framesDrawn++;
  }

  private drawLitWindows(
    ctx: any,
    city: City,
    frame: FrameResult,
    geom: SceneGeom,
    quality: 0 | 1 | 2,
    mirror: boolean,
    timeMs = 0,
  ): void {
    const horizon = geom.horizon;
    for (const [key, fw] of frame.lit) {
      const g = geom.winGeom.get(key);
      if (!g) continue;
      let y = g.y;
      if (mirror) {
        y = horizon + (horizon - (g.y + g.h)) * 0.55 + Math.sin(timeMs / 700 + g.x * 0.05) * 0.8;
      }
      if (fw.isText) {
        if (quality < 2) {
          const gs = g.w * (quality === 0 ? 3.4 : 2.4);
          ctx.globalAlpha = Math.min(1, fw.brightness) * (mirror ? 0.55 : 0.85);
          ctx.drawImage(this.glow, g.x + g.w / 2 - gs / 2, y + g.h / 2 - gs / 2, gs, gs);
        }
        ctx.globalAlpha = Math.min(1, fw.brightness) * (mirror ? 0.6 : 1);
        ctx.fillStyle = fw.color;
        ctx.fillRect(g.x, y, g.w, g.h);
      } else {
        ctx.globalAlpha = fw.brightness * (mirror ? 0.55 : 0.75);
        ctx.fillStyle = fw.color;
        ctx.fillRect(g.x, y, g.w, g.h);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawAviationLights(ctx: any, city: City, geom: SceneGeom, timeMs: number): void {
    city.buildings.forEach((b, i) => {
      if (b.antennaHeight <= 0) return;
      const rect = geom.buildingRects.get(b.id)!;
      const ax = rect.x + rect.w / 2;
      const ay = rect.top - b.antennaHeight * geom.scaleY;
      const blink = Math.sin(timeMs / 800 + i * 1.3) > 0.55 ? 1 : 0.12; // slow blink
      ctx.globalAlpha = blink;
      ctx.fillStyle = "#ff4444";
      ctx.beginPath();
      ctx.arc(ax, ay, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  /** M0-compatible wrapper: compute a frame and draw it. */
  render(city: City, mapped: MapResult, intensity: number, timeMs = 0): void {
    const frame = computeFrame(city, mapped, intensity, timeMs);
    this.renderFrame(city, frame, { timeMs });
  }

  destroy(): void {
    this.staticCache = null;
    this.structureCache = null;
    this.staticKey = "";
    this.structureKey = "";
    this.geom = null;
  }
}

export interface CityLightEngine {
  load(config: unknown): Promise<void>;
  play(): void;
  pause(): void;
  seek(time: number): void;
  resize(w: number, h: number): void;
  renderAt(time: number): void;
  destroy(): void;
}
