import { AMBIENT_COLORS, hashSeed, type Building, type City } from "../city/city";
import type { MapResult } from "../mapping/mapper";
import { createCanvas, type CanvasLike } from "./canvasFactory";
import { getTheme, type Theme } from "../themes/themes";
import { ART_DIRECTION, planDistantSkyline } from "../themes/artDirection";
import {
  cameraFromLayerTransform,
  fitLayerTransformToBounds,
  layerTransform,
  transformBounds,
  type Bounds,
  type CameraTransform,
} from "./camera";
import {
  buildWeatherField,
  weatherParticlesAt,
  DISPLAY_WEATHER_ALPHA,
  type WeatherField,
  type WeatherKind,
} from "./weather";
import type { FireworkFrame } from "./fireworks";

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
  /** U7: a firework word in the sky this frame (world coordinates) */
  firework?: FireworkFrame & { color: string };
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
  opts: { ambientScale?: number; textColor?: string; ambientPalette?: readonly string[] } = {},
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
        // Theme ambient palette (§9): remap the city's seeded ambient color
        // through the theme palette by its index in AMBIENT_COLORS.
        let color = win.color;
        if (opts.ambientPalette && opts.ambientPalette.length) {
          const idx = AMBIENT_COLORS.indexOf(win.color);
          if (idx >= 0) color = opts.ambientPalette[idx % opts.ambientPalette.length]!;
        }
        lit.set(key, { brightness: v, color, isText: false });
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

// U8 glow levels. The reflection keeps the calibrated 0.55 : 0.85 ratio of
// its halo to the facade halo (pinned by the review regression suite).
export const TEXT_GLOW_ALPHA = 1;
const SHIMMER_COLOR = "#fffaf0";
/** A tower needs this many lit text windows before its wall catches light. */
const SPILL_MIN_WINDOWS = 8;
export const REFLECTION_GLOW_ALPHA = TEXT_GLOW_ALPHA * (0.55 / 0.85);

/** U8 reflection shimmer: a sparse, travelling glint on mirrored text
 *  windows. Closed-form in time and position (0..1). */
export function reflectionShimmer(x: number, y: number, timeMs: number, seedPhase: number): number {
  const wave = Math.sin(timeMs / 360 - x * 0.075 + y * 0.21 + seedPhase) *
    Math.sin(timeMs / 910 + x * 0.031 + seedPhase * 1.7);
  return wave > 0.35 ? ((wave - 0.35) / 0.65) ** 2 : 0;
}

// ---------------------------------------------------------------------------
// Canvas sizing (§14): DPR cap + total-pixel cap for high-DPR devices.
// ---------------------------------------------------------------------------
/** Global backing-store ceiling for the stage canvas (1920×1080). */
export const MAX_CANVAS_PIXELS = 2_073_600;

export function fitCanvasSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  dprCap = 2,
  maxPixels = MAX_CANVAS_PIXELS,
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
  /** Tier the scaler returns to on reset (M6, §13): the app seeds this
   *  from an environment heuristic (small screen / coarse pointer /
   *  save-data → start one tier lower) unless the user pinned a quality. */
  startLevel: 0 | 1 | 2 = 0;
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
    this.level = this.startLevel;
    this.ema = 16;
    this.slowStreak = 0;
    this.fastStreak = 0;
  }
}

// ---------------------------------------------------------------------------
// Layered renderer (§4.2 + §8 + §9). Parallax factors per layer; the camera
// transform is scaled by each layer's factor so nearer layers move more.
//   1 sky+celestial (static cache)   2 far skyline (static cache)
//   3 mid buildings (structure)      4 display buildings (structure+windows)
//   5 foreground shore + rooftops    6 water + reflection
//   7 atmosphere (clouds/fog/weather) 8 post (bloom glow, vignette, grain)
// Every visual parameter comes from the active Theme (§9) — the renderer
// holds no hard-coded palette of its own anymore.
// ---------------------------------------------------------------------------
export const PARALLAX = { sky: 0.05, far: 0.15, mid: 0.6, display: 0.6, foreground: 1.15, water: 0.6 } as const;

export function staticCacheKey(seed: number, w: number, h: number, theme: string): string {
  return `static|${seed}|${w}x${h}|${theme}`;
}
export function structureCacheKey(city: City, w: number, h: number, theme: string): string {
  return `struct|${city.seed}|${city.layout}|${city.worldWidth}x${city.worldHeight}|${city.buildings.length}|${w}x${h}|${theme}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 217, 138];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Give very light neutral text a little compositing headroom. The same
 * display color feeds its body and halo, so overlapping glows cannot push
 * a white glyph to flat white. Keep chromatic colors and frame data intact. */
function windowLightColor(color: string): string {
  const [r, g, b] = hexToRgb(color);
  const peak = Math.max(r, g, b);
  if (Math.min(r, g, b) < 230 || peak <= 240) return color;
  const k = 240 / peak;
  return "#" + [r, g, b].map(v => Math.round(v * k).toString(16).padStart(2, "0")).join("");
}

/** Pre-rendered radial glow sprite (§8.1/§14): core color → soft falloff.
 *  Sprites are drawn scaled to several radii; the hot loop never touches
 *  shadowBlur or per-window gradients. */
export function makeGlowSprite(size = 64, color = "#ffd98a"): CanvasLike {
  const c = createCanvas(size, size);
  const ctx = c.getContext("2d");
  const [r, g, b] = hexToRgb(color);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
  grad.addColorStop(0.3, `rgba(${r},${g},${b},0.38)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

interface ScreenWin { x: number; y: number; w: number; h: number }
interface LightBloom {
  /** quarter-size image of all bloom tiers, folded together */
  image: CanvasLike;
  frame: FrameResult;
  textSum: number;
  /** 0..1: how much of a full sentence is lit (drives the wide tier) */
  fill: number;
  /** texels of `image` that can hold light (null = nothing to add) */
  region: { sx: number; sy: number; sw: number; sh: number } | null;
}
interface SceneGeom {
  scaleX: number;
  scaleY: number;
  horizon: number;
  winGeom: Map<string, ScreenWin>;
  buildingRects: Map<string, { x: number; top: number; w: number; h: number }>;
}

export interface RenderFrameOpts {
  timeMs?: number;
  quality?: 0 | 1 | 2;
  /** legacy single-axis zoom (M1 tests) — mapped to a camera transform */
  zoom?: number;
  camera?: CameraTransform;
  theme?: string;
  /** effective weather for this frame; null = force clear */
  weather?: { kind: WeatherKind; intensity: number } | null;
  /** post bloom multiplier (theme.post.bloom × lighting.glow by the engine) */
  bloom?: number;
}

export class CanvasRenderer {
  private staticCache: CanvasLike | null = null;
  private staticKey = "";
  private structureCache: CanvasLike | null = null;
  private structureKey = "";
  private geom: SceneGeom | null = null;
  private cityRef: City | null = null;
  private glowSprites = new Map<string, CanvasLike>();
  private cloudSprites: CanvasLike[] | null = null;
  private cloudSpriteKey = "";
  private vignetteCache: CanvasLike | null = null;
  private vignetteKey = "";
  private grainTile: CanvasLike | null = null;
  /** Per-frame gradient caches (M6 perf): the post-bloom radial and the
   *  reflection fade linear gradients depend only on scene geometry +
   *  theme + bloom, all stable across frames of a show — recreating them
   *  every frame was pure waste in the hot loop. */
  private bloomGradientCache: { key: string; grad: any } | null = null;
  private reflectionFadeCache: { key: string; grad: any } | null = null;
  private weatherField: WeatherField | null = null;
  private weatherKey = "";
  /** Light-bloom chain (1/4 → 1/8 → 1/16 of the frame): see buildLightBloom. */
  private bloomBufs: { key: string; bufs: CanvasLike[] } | null = null;
  themeId = "midnight-gold";
  /** result of the last camera clamp (§8.6): what was asked vs what was used */
  lastCameraClamp: { clamped: boolean; requested: CameraTransform; effective: CameraTransform } | null = null;
  stats = { staticBuilds: 0, structureBuilds: 0, framesDrawn: 0, cameraClamps: 0 };

  constructor(private canvas: CanvasLike) {}

  get theme(): Theme {
    return getTheme(this.themeId);
  }

  resize(w: number, h: number): void {
    this.canvas.width = w;
    this.canvas.height = h;
    this.staticCache = null;
    this.structureCache = null;
    this.staticKey = "";
    this.structureKey = "";
    this.geom = null;
    this.vignetteCache = null;
    this.vignetteKey = "";
  }

  /** Build/refresh cached layers for a city. Safe to call every frame —
   *  caches are keyed and only rebuilt when seed/size/theme/city change. */
  setScene(city: City, theme = this.themeId): void {
    this.themeId = theme;
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (!W || !H) return;
    const th = this.theme;
    const sKey = staticCacheKey(city.seed, W, H, theme);
    if (this.staticKey !== sKey) {
      this.staticCache = this.buildStaticLayer(city, W, H, th);
      this.staticKey = sKey;
      this.stats.staticBuilds++;
    }
    const gKey = structureCacheKey(city, W, H, theme);
    if (this.structureKey !== gKey) {
      this.geom = this.computeGeom(city, W, H, th);
      this.structureCache = this.buildStructureLayer(city, this.geom, W, H, th);
      this.structureKey = gKey;
      this.stats.structureBuilds++;
    }
    this.cityRef = city;
  }

  private computeGeom(city: City, W: number, H: number, theme: Theme): SceneGeom {
    const horizon = H * (1 - theme.water.band);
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

  // -- Layer 1+2: sky, celestial, far skyline, haze, water base (static) --
  private buildStaticLayer(city: City, W: number, H: number, theme: Theme): CanvasLike {
    const sc = createCanvas(W, H);
    const s = sc.getContext("2d");
    const horizon = H * (1 - theme.water.band);
    const art = ART_DIRECTION[theme.id];
    const skyFraction = horizon / H;
    const grad = s.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.sky.top);
    grad.addColorStop(skyFraction * 0.55, theme.sky.upper);
    grad.addColorStop(skyFraction, theme.sky.horizon);
    grad.addColorStop(1, theme.sky.bottom);
    s.fillStyle = grad;
    s.fillRect(0, 0, W, H);
    // Broad, localized light pollution. This lives BEHIND the distant
    // architecture, not over the message windows; no extra full-size layer.
    if (art.skyGlowAlpha > 0) {
      const cx = W * art.skyGlowX;
      const radius = Math.max(H * 0.47, W * 0.37);
      const glow = s.createRadialGradient(cx, horizon, 0, cx, horizon, radius);
      glow.addColorStop(0, `rgba(${theme.haze.rgb},${art.skyGlowAlpha})`);
      glow.addColorStop(0.52, `rgba(${theme.haze.rgb},${art.skyGlowAlpha * 0.32})`);
      glow.addColorStop(1, `rgba(${theme.haze.rgb},0)`);
      s.fillStyle = glow;
      s.fillRect(0, 0, W, horizon);
    }
    // stars (seeded, deterministic; size is proportional to the frame)
    let a = (city.seed * 2654435761) >>> 0;
    const rnd = () => {
      a = (Math.imul(a ^ (a >>> 15), 2246822519) ^ (a >>> 13)) >>> 0;
      return a / 4294967296;
    };
    s.fillStyle = "#dfe8ff";
    for (let i = 0; i < theme.stars.count; i++) {
      const sx = rnd() * W;
      const sy = rnd() * horizon * 0.7;
      s.globalAlpha = theme.stars.maxAlpha * (0.14 + rnd() * 0.80);
      const bright = rnd() < 0.09;
      const radius = Math.max(0.55, H * (bright ? 0.0022 : 0.0011));
      s.fillRect(sx, sy, radius, radius);
    }
    s.globalAlpha = 1;
    // moon + halo (§8.3): phase = a sky-colored shadow disc offset sideways
    if (theme.moon.visible) {
      const mx = W * theme.moon.x;
      const my = H * theme.moon.y;
      const mr = Math.max(2, H * 0.03) * theme.moon.radius;
      const haloR = mr * 3.2;
      const [hr, hg, hb] = hexToRgb(theme.moon.color);
      const halo = s.createRadialGradient(mx, my, mr * 0.4, mx, my, haloR);
      halo.addColorStop(0, `rgba(${hr},${hg},${hb},${theme.moon.haloAlpha})`);
      halo.addColorStop(0.45, `rgba(${hr},${hg},${hb},${theme.moon.haloAlpha * 0.16})`);
      halo.addColorStop(1, `rgba(${hr},${hg},${hb},0)`);
      s.fillStyle = halo;
      s.fillRect(mx - haloR, my - haloR, haloR * 2, haloR * 2);
      // Subtle radial modelling makes the moon a disc, not a white sticker.
      const disc = s.createRadialGradient(mx - mr * 0.23, my - mr * 0.25, 0, mx, my, mr);
      disc.addColorStop(0, theme.moon.color);
      disc.addColorStop(0.78, theme.moon.color);
      disc.addColorStop(1, `rgba(${Math.round(hr * 0.76)},${Math.round(hg * 0.80)},${Math.round(hb * 0.85)},1)`);
      s.fillStyle = disc;
      s.beginPath();
      s.arc(mx, my, mr, 0, Math.PI * 2);
      s.fill();
      if (theme.moon.phase > 0) {
        // Phase shadow, CLIPPED to the moon disc so it never shows against
        // the halo/sky: phase 0 = full moon (shadow clear), phase 1 = deep
        // crescent (shadow nearly concentric).
        const dx = mx + (1.92 - theme.moon.phase * 1.9) * mr;
        const dy = my - mr * 0.12;
        s.fillStyle = theme.sky.top;
        s.globalAlpha = 0.45;
        if (typeof s.clip === "function" && typeof s.save === "function") {
          s.save();
          s.beginPath();
          s.arc(mx, my, mr, 0, Math.PI * 2);
          s.clip();
          // A feathered terminator: a hard-edged shadow disc read as a bite
          // taken out of the moon, not as its phase.
          const [sr, sg, sb] = hexToRgb(theme.sky.top);
          const shade = s.createRadialGradient(dx, dy, mr * 0.55, dx, dy, mr * 1.12);
          shade.addColorStop(0, `rgba(${sr},${sg},${sb},0.62)`);
          shade.addColorStop(0.6, `rgba(${sr},${sg},${sb},0.4)`);
          shade.addColorStop(1, `rgba(${sr},${sg},${sb},0)`);
          s.globalAlpha = 1;
          s.fillStyle = shade;
          s.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
          s.restore();
        } else {
          s.globalAlpha = 0.22;
          s.beginPath();
          s.arc(dx, dy, mr * 0.92, 0, Math.PI * 2);
          s.fill();
        }
        s.globalAlpha = 1;
      }
      // Maria: a few soft, overlapping low-contrast patches instead of one
      // grey dot — the face of the moon, not a sticker.
      for (const [ox, oy, rr, al] of [
        [-0.32, -0.22, 0.26, 0.10], [-0.08, -0.34, 0.18, 0.08], [0.12, 0.12, 0.22, 0.07],
        [-0.36, 0.2, 0.14, 0.06], [-0.18, 0.02, 0.12, 0.09],
      ] as const) {
        s.fillStyle = `rgba(110,106,92,${al})`;
        s.beginPath();
        s.arc(mx + ox * mr, my + oy * mr, rr * mr, 0, Math.PI * 2);
        s.fill();
      }
    }
    // Layer 2: aerial perspective. Two bounded silhouette tiers, with
    // independently seeded height/width/roof variations and sparse lamps.
    // All detail stays behind the existing city and its display facades.
    for (const b of planDistantSkyline(city.seed, W / H, art)) {
      const x = b.x * W;
      const bw = b.width * W;
      const bh = Math.min(horizon * 0.44, b.height * H);
      const top = horizon - bh;
      const distant = b.tier === 0;
      s.fillStyle = distant ? `rgba(${art.distantRgb},${art.distantAlpha})` : theme.farSkyline;
      s.fillRect(x, top, bw, bh);
      if (b.roof === "step") {
        s.fillRect(x + bw * 0.18, top - bh * 0.10, bw * 0.64, bh * 0.12);
      } else if (b.roof === "mast") {
        const mastW = Math.max(0.45, H * 0.0011);
        const mastH = bh * 0.14;
        s.fillRect(x + bw * (0.42 + 0.16 * b.detail), top - mastH, mastW, mastH);
      }
      if (!distant && b.lamps > 0 && bw > 2) {
        s.fillStyle = `rgba(${art.distantLightRgb},${art.distantLightAlpha})`;
        const lampW = Math.max(0.45, Math.min(bw * 0.09, H * 0.002));
        for (let k = 0; k < b.lamps; k++) {
          s.fillRect(x + bw * (0.25 + 0.30 * b.detail), top + bh * (0.26 + k * 0.24), lampW, lampW * 1.15);
        }
      }
    }
    // Height-relative haze creates distance at every aspect/size, including
    // U2's small covers. Keep its opacity independent of frame resolution.
    const hazeHeight = H * 0.145;
    const haze = s.createLinearGradient(0, horizon - hazeHeight, 0, horizon + hazeHeight * 0.34);
    haze.addColorStop(0, `rgba(${theme.haze.rgb},0)`);
    haze.addColorStop(0.74, `rgba(${theme.haze.rgb},${theme.haze.alpha})`);
    haze.addColorStop(1, `rgba(${theme.haze.rgb},0)`);
    s.fillStyle = haze;
    s.fillRect(0, horizon - hazeHeight, W, hazeHeight * 1.34);
    // water base (layer 6 base; reflections are drawn per frame)
    const water = s.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, theme.water.top);
    water.addColorStop(1, theme.water.bottom);
    s.fillStyle = water;
    s.fillRect(0, horizon, W, H - horizon);
    return sc;
  }

  // -- Layers 3+4 structure: bodies, materials, roofs, unlit glass (§8.2) --
  private buildStructureLayer(city: City, geom: SceneGeom, W: number, H: number, theme: Theme): CanvasLike {
    const sc = createCanvas(W, H);
    const s = sc.getContext("2d");
    const { scaleY, horizon } = geom;
    const art = ART_DIRECTION[theme.id];
    const hairline = Math.max(0.45, Math.min(1.6, H * 0.0015));
    let bIndex = 0;
    for (const b of city.buildings) {
      const rect = geom.buildingRects.get(b.id)!;
      const { x: bx, top, w: bw, h: bh } = rect;
      const mat = theme.materials[b.material];
      if (theme.silhouette) {
        // Minimal Noir: flat silhouette, crisp roofline, no facade detail —
        // only the window dots (drawn per frame) carry information.
        s.fillStyle = mat.bottom;
        s.fillRect(bx, top, bw, bh);
        s.fillStyle = mat.top;
        s.fillRect(bx, top, bw, hairline);
        if (b.antennaHeight > 0) {
          s.fillRect(bx + bw / 2 - hairline / 2, top - b.antennaHeight * scaleY, hairline, b.antennaHeight * scaleY);
        }
        bIndex++;
        continue;
      }
      // side face (pseudo-depth shading, §8.2)
      // Scale side depth with the frame and facade width. Fixed pixel
      // extrusion overwhelmed narrow buildings in mobile/theme covers.
      const sideW = Math.min(bw * 0.18, Math.max(H * 0.003, b.depth * H * 0.018));
      s.fillStyle = mat.bottom;
      s.beginPath();
      s.moveTo(bx + bw, top + sideW * 0.5);
      s.lineTo(bx + bw + sideW, top);
      s.lineTo(bx + bw + sideW, horizon);
      s.lineTo(bx + bw, horizon);
      s.closePath();
      s.fill();
      s.fillStyle = "rgba(0,0,0,0.38)";
      s.fill();
      // A dark, subdued lateral edge; no stroke/glow on text windows.
      s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * 0.34})`;
      s.fillRect(bx + bw + Math.max(0, sideW - hairline), top + sideW * 0.25, Math.min(hairline, sideW), Math.max(0, bh - sideW * 0.25));
      // body with material gradient
      if (b.roof === "stepped" || b.type === "stepped") {
        const g2 = s.createLinearGradient(0, top, 0, top + bh);
        g2.addColorStop(0, mat.top);
        g2.addColorStop(1, mat.bottom);
        s.fillStyle = g2;
        s.fillRect(bx, top, bw, bh);
        s.fillRect(bx + bw * 0.14, top - bh * 0.1, bw * 0.72, bh * 0.12);
        s.fillRect(bx + bw * 0.3, top - bh * 0.17, bw * 0.4, bh * 0.09);
      } else {
        const g = s.createLinearGradient(0, top, 0, top + bh);
        g.addColorStop(0, mat.top);
        g.addColorStop(1, mat.bottom);
        s.fillStyle = g;
        s.fillRect(bx, top, bw, bh);
      }
      // Directional material finish, cached with the facade. One subtle
      // broad sheen for glass; metal/concrete get restrained lateral falloff.
      const sheen = s.createLinearGradient(bx, top, bx + bw, top + bh * 0.3);
      const edge = art.edgeAlpha * (b.material === "glass" ? 0.62 : 0.28);
      sheen.addColorStop(0, `rgba(${art.edgeRgb},${edge})`);
      sheen.addColorStop(0.38, `rgba(${art.edgeRgb},0)`);
      sheen.addColorStop(0.77, "rgba(0,0,0,0.015)");
      sheen.addColorStop(1, "rgba(0,0,0,0.15)");
      s.fillStyle = sheen;
      s.fillRect(bx, top, bw, bh);
      // Rooftops read as dark architecture with a slim rim, not bright
      // triangles or thick neon outlines. Mapped facade geometry is unchanged.
      s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha})`;
      if (b.roof === "crown") {
        s.beginPath();
        s.fillStyle = mat.top;
        const crownH = Math.min(bw * 0.24, 12 * scaleY);
        s.moveTo(bx, top);
        s.lineTo(bx + bw * 0.30, top - crownH);
        s.lineTo(bx + bw * 0.70, top - crownH);
        s.lineTo(bx + bw, top);
        s.closePath();
        s.fill();
        s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha})`;
        s.fillRect(bx + bw * 0.30, top - crownH, bw * 0.40, hairline);
      } else if (b.roof === "spire" || b.roof === "antenna") {
        s.fillStyle = `rgba(${art.edgeRgb},${Math.min(0.42, art.edgeAlpha * 2.2)})`;
        s.fillRect(bx + bw / 2 - hairline / 2, top - b.antennaHeight * scaleY, hairline, b.antennaHeight * scaleY);
        if (b.roof === "antenna") {
          const crossW = Math.min(bw * 0.28, H * 0.014);
          s.fillRect(bx + bw / 2 - crossW / 2, top - b.antennaHeight * scaleY * 0.6, crossW, hairline);
        }
      } else if (b.roof === "stepped" || b.type === "stepped") {
        s.fillRect(bx + bw * 0.30, top - bh * 0.17, bw * 0.40, hairline);
        s.fillRect(bx + bw * 0.14, top - bh * 0.10, bw * 0.72, hairline);
      }
      s.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha})`;
      s.fillRect(bx, top, bw, hairline);
      // unlit window glass with seeded per-window reflection variation
      // (§8.1: subtle glass reflection differs window to window)
      let wIndex = 0;
      for (const win of b.windows) {
        const g = geom.winGeom.get(`${b.id}:${win.row}:${win.col}`)!;
        const jitter = hash01((bIndex + 1) * 100003 + wIndex * 131);
        // Unlit glass is mostly dark: a uniform pale grid read as wallpaper
        // and flattened the city. Whole floors vary (blinds, tint, sky
        // reflection) and a few panes catch the sky, so the facade has
        // grain and the lit message has real darkness to stand against.
        const floor = hash01((bIndex + 1) * 7919 + win.row * 104729);
        const catchLight = jitter > 0.93 ? 0.35 : 0;
        // Values above 1 are ignored by Canvas2D, causing stale alpha.
        s.globalAlpha = Math.min(1, 0.2 + floor * 0.28 + jitter * jitter * 0.22 + catchLight);
        s.fillStyle = mat.glass;
        s.fillRect(g.x, g.y, g.w, g.h);
        wIndex++;
      }
      s.globalAlpha = 1;
      // facade treatments: mullion grid for curtain glass, floor banding
      // for banded facades and concrete (§8.2)
      if (b.facade === "curtain-glass") {
        s.fillStyle = mat.overlay;
        for (let c = 0; c <= b.windowCols; c += 3) {
          const gx = bx + (4 + c * (b.windowWidth + b.windowGapX)) * geom.scaleX;
          s.fillRect(gx, top, hairline, bh);
        }
      }
      if (b.facade === "banded" || b.material === "concrete") {
        s.fillStyle = mat.overlay;
        for (let r = 0; r <= b.windowRows; r += 4) {
          const gy = top + (5 + r * (b.windowHeight + b.windowGapY)) * scaleY;
          s.fillRect(bx, gy, bw, hairline);
        }
      }
      // ground shadow line
      s.fillStyle = "rgba(0,0,0,0.35)";
      s.fillRect(bx - hairline, horizon - hairline, bw + sideW + hairline * 2, hairline * 2);
      bIndex++;
    }
    return sc;
  }

  private glowFor(color: string): CanvasLike {
    let sprite = this.glowSprites.get(color);
    if (!sprite) {
      if (this.glowSprites.size > 24) this.glowSprites.clear(); // bounded cache
      sprite = makeGlowSprite(96, color);
      this.glowSprites.set(color, sprite);
    }
    return sprite;
  }

  /** Cloud sprites in three fixed sizes, drawn with the 3-arg drawImage so
   *  cloud rendering never masquerades as a window-glow draw (the M2
   *  regression suite observes sized drawImage calls as glows). */
  private cloudSpritesFor(theme: Theme): CanvasLike[] {
    const key = theme.clouds.tint;
    if (this.cloudSprites && this.cloudSpriteKey === key) return this.cloudSprites;
    const [r, g, b] = hexToRgb(theme.clouds.tint);
    const sprites = [192, 256, 320].map((w) => {
      const h = w / 2;
      const c = createCanvas(w, h);
      const ctx = c.getContext("2d");
      const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(1, 0.45);
      ctx.translate(-w / 2, -h / 2);
      ctx.fillRect(0, -h * 0.6, w, h * 2.2);
      ctx.restore();
      return c;
    });
    this.cloudSprites = sprites;
    this.cloudSpriteKey = key;
    return sprites;
  }

  private vignetteFor(W: number, H: number, theme: Theme): CanvasLike {
    const key = `${W}x${H}|${theme.id}|${theme.post.vignette}`;
    if (this.vignetteCache && this.vignetteKey === key) return this.vignetteCache;
    const c = createCanvas(W, H);
    const ctx = c.getContext("2d");
    const r = Math.hypot(W, H) / 2;
    const grad = ctx.createRadialGradient(W / 2, H / 2, r * 0.42, W / 2, H / 2, r);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(0,0,0,${(theme.post.vignette * 0.55).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    this.vignetteCache = c;
    this.vignetteKey = key;
    return c;
  }

  private grainTileFor(): CanvasLike {
    if (this.grainTile) return this.grainTile;
    const c = createCanvas(128, 128);
    const ctx = c.getContext("2d");
    let a = 987654321 >>> 0;
    const rnd = () => {
      a = (Math.imul(a ^ (a >>> 15), 2246822519) ^ (a >>> 13)) >>> 0;
      return a / 4294967296;
    };
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(rnd() * 255);
      ctx.fillStyle = `rgba(${v},${v},${v},${0.05 + rnd() * 0.1})`;
      ctx.fillRect(Math.floor(rnd() * 128), Math.floor(rnd() * 128), 1, 1);
    }
    this.grainTile = c;
    return c;
  }

  /** Screen rects of the frame's lit windows (facade space, untransformed).
   *  Used by the camera clamp and by visual-regression tests. */
  litScreenRects(frame: FrameResult): { x: number; y: number; w: number; h: number; isText: boolean }[] {
    if (!this.geom) return [];
    const out: { x: number; y: number; w: number; h: number; isText: boolean }[] = [];
    for (const [key, fw] of frame.lit) {
      const g = this.geom.winGeom.get(key);
      if (g) out.push({ x: g.x, y: g.y, w: g.w, h: g.h, isText: fw.isText });
    }
    return out;
  }

  /** Screen bounds of the frame's firework word (U7), untransformed. */
  fireworkScreenBounds(frame: FrameResult): Bounds | null {
    const fw = frame.firework;
    if (!fw || !this.geom || (!fw.sparks.length && !fw.rockets.length)) return null;
    const { scaleX, scaleY, horizon } = this.geom;
    return {
      minX: fw.bounds.minX * scaleX,
      maxX: fw.bounds.maxX * scaleX,
      minY: horizon - fw.bounds.maxY * scaleY,
      maxY: horizon - fw.bounds.minY * scaleY,
    };
  }

  textBounds(frame: FrameResult): Bounds | null {
    let b: Bounds | null = this.fireworkScreenBounds(frame);
    for (const r of this.litScreenRects(frame)) {
      if (!r.isText) continue;
      if (!b) b = { minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h };
      else {
        b.minX = Math.min(b.minX, r.x);
        b.minY = Math.min(b.minY, r.y);
        b.maxX = Math.max(b.maxX, r.x + r.w);
        b.maxY = Math.max(b.maxY, r.y + r.h);
      }
    }
    return b;
  }

  /** Foreground screen rects (M3 redesign): every foreground shape stands
   *  on the near shore at the very bottom edge — base exactly at H. */
  foregroundScreenRects(city: City): { x: number; y: number; w: number; h: number; bottom: number }[] {
    if (!this.geom) return [];
    const H = this.canvas.height;
    return city.foreground.map((f) => {
      const fh = f.height * this.geom!.scaleY;
      return {
        x: f.x * this.geom!.scaleX,
        y: H - fh,
        w: f.width * this.geom!.scaleX,
        h: fh,
        bottom: H,
      };
    });
  }

  private applyLayer(
    ctx: any,
    cam: CameraTransform,
    factor: number,
    W: number,
    horizon: number,
  ): void {
    const t = layerTransform(cam, factor, W, this.canvas.height);
    ctx.translate(W / 2 + t.tx, horizon + t.ty);
    ctx.scale(t.s, t.s);
    ctx.translate(-W / 2, -horizon);
  }

  renderFrame(city: City, frame: FrameResult, opts: RenderFrameOpts = {}): void {
    const timeMs = opts.timeMs ?? 0;
    const quality = opts.quality ?? 0;
    const theme = opts.theme ? getTheme(opts.theme) : this.theme;
    if (opts.theme) this.themeId = opts.theme;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (!W || !H) return;
    this.setScene(city, theme.id);
    const geom = this.geom!;
    const horizon = geom.horizon;
    const bloom = opts.bloom ?? theme.post.bloom;

    // --- camera (§8.6): request → clamp against the text bounds → use ---
    const requested: CameraTransform =
      opts.camera ?? (opts.zoom !== undefined ? { zoom: opts.zoom, panX: 0, panY: 0 } : { zoom: 1, panX: 0, panY: 0 });
    let effective = requested;
    const bounds = this.textBounds(frame);
    if (bounds) {
      const dispT = layerTransform(requested, PARALLAX.display, W, H);
      const fit = fitLayerTransformToBounds(bounds, dispT, W / 2, horizon, W, H, 0);
      if (fit.clamped) {
        this.stats.cameraClamps++;
        effective = cameraFromLayerTransform(fit.transform, PARALLAX.display, W, H);
      }
      this.lastCameraClamp = { clamped: fit.clamped, requested, effective };
    }

    // --- weather field (deterministic; rebuilt only on key change) ---
    const effWeather = opts.weather === null ? { kind: "clear" as WeatherKind, intensity: 0 } : (opts.weather ?? theme.weather);
    const wKey = `${city.seed}|${effWeather.kind}|${effWeather.intensity}|${quality}`;
    if (this.weatherKey !== wKey) {
      this.weatherField = buildWeatherField(city.seed, effWeather.kind, effWeather.intensity, quality);
      this.weatherKey = wKey;
    }
    const field = this.weatherField!;

    // layers 1+2 (static: sky, celestial, far skyline, haze, water base)
    if (this.staticCache) ctx.drawImage(this.staticCache, 0, 0);
    // clouds (§8.3): separately cached tinted sprites, slow seeded drift
    if (theme.clouds.count > 0 && theme.clouds.alpha > 0) {
      const sprites = this.cloudSpritesFor(theme);
      ctx.save();
      this.applyLayer(ctx, effective, PARALLAX.sky, W, horizon);
      ctx.globalAlpha = theme.clouds.alpha;
      for (let i = 0; i < theme.clouds.count; i++) {
        const h1 = hash01(city.seed * 31 + i * 7919);
        const h2 = hash01(city.seed * 57 + i * 104729);
        const sprite = sprites[i % sprites.length]!;
        const speed = 0.0016 + h1 * 0.0022; // fraction of width per second
        const cx = (((h1 * 1.3 + (timeMs / 1000) * speed) % 1.3) - 0.15) * W;
        const cy = h2 * horizon * 0.34;
        ctx.drawImage(sprite, cx - sprite.width / 2, cy - sprite.height / 2);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // fog back pass (§8.4): bands veil the skyline, buildings stay in front
    if (field.kind === "fog") this.drawFog(ctx, field, W, H, 1);
    // layers 3+4: structure + windows, with display parallax
    ctx.save();
    this.applyLayer(ctx, effective, PARALLAX.display, W, horizon);
    // U7 firework: sparks sit in the sky BEHIND the city (shells rise from
    // the streets between the towers); the burst flash lights the facades.
    if (frame.firework && !frame.firework.foreground) this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, false);
    if (this.structureCache) ctx.drawImage(this.structureCache, 0, 0);
    // U8: warm light spilled on the walls around lit text, under the windows.
    if (quality < 2 && bloom > 0) this.drawWallSpill(ctx, frame, geom, theme, bloom);
    ctx.restore();
    // light bloom: the halo goes UNDER the opaque window bodies
    // (same display transform is re-applied right after).
    const seedPhase = (city.seed % 7) * 0.9;
    const lightBloom = quality < 2 && bloom > 0
      ? this.buildLightBloom(frame, geom, theme, quality, bloom, effective, timeMs, seedPhase)
      : null;
    if (lightBloom) this.compositeLightBloom(ctx, lightBloom, "sky", effective, horizon);
    ctx.save();
    this.applyLayer(ctx, effective, PARALLAX.display, W, horizon);
    this.drawLitWindows(ctx, frame, geom, quality, bloom);
    this.drawAviationLights(ctx, city, geom, timeMs, theme);
    // A tall skyline can leave no usable sky; its bounded fallback stays visible.
    if (frame.firework?.foreground) this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, false);
    if (frame.firework) this.drawFireworkFlash(ctx, frame.firework, geom, false);
    ctx.restore();
    // layer 6: water reflection (§8.5) — offscreen mirrored lit map, faded
    // with depth, blitted in vertical strips with per-column ripple phase
    if (quality < 2) this.drawReflection(ctx, city, frame, geom, theme, quality, bloom, effective, timeMs, field);
    // Light pillars and sparkle ride over the reflection, but behind land.
    if (lightBloom) this.compositeLightBloom(ctx, lightBloom, "water", effective, horizon);
    if (lightBloom && quality === 0) this.drawWaterGlints(ctx, lightBloom, geom, theme, effective, timeMs, seedPhase);
    // layer 5: foreground — near shore band + rooftops standing on it (§4.2)
    this.drawForeground(ctx, city, geom, theme, effective, timeMs);
    // fog front pass (halved) + rain/snow (§8.4, text-protected)
    if (field.kind === "fog") this.drawFog(ctx, field, W, H, 0.5);
    if (field.kind !== "clear" && field.kind !== "fog") {
      this.drawWeather(ctx, city, field, geom, W, H, timeMs, effective);
    }
    // layer 8: post — facade bloom glow, atmosphere motes, vignette, grain
    if (quality === 0) {
      const disp = city.buildings.filter((b) => b.isDisplay);
      if (disp.length) {
        const first = geom.buildingRects.get(disp[0]!.id)!;
        const last = geom.buildingRects.get(disp[disp.length - 1]!.id)!;
        const cx = (first.x + last.x + last.w) / 2;
        const cy = horizon - (first.h + last.h) / 4;
        const r = Math.max(last.x + last.w - first.x, 200) * 0.75;
        const bloomKey = `${theme.id}|${cx.toFixed(1)}|${cy.toFixed(1)}|${r.toFixed(1)}|${(0.13 * bloom).toFixed(3)}`;
        if (!this.bloomGradientCache || this.bloomGradientCache.key !== bloomKey) {
          const [gr, gg, gb] = hexToRgb(theme.glowColor);
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          g.addColorStop(0, `rgba(${gr},${gg},${gb},${(0.13 * bloom).toFixed(3)})`);
          g.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
          this.bloomGradientCache = { key: bloomKey, grad: g };
        }
        ctx.fillStyle = this.bloomGradientCache.grad;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.fillStyle = "rgba(200,220,255,0.16)";
      for (let i = 0; i < 22; i++) {
        const px = ((i * 173 + Math.floor(timeMs / 60) * (1 + (i % 3))) % (W + 40)) - 20;
        const py = (i * 89) % Math.floor(horizon * 0.85) + Math.sin(timeMs / 1400 + i) * 3;
        ctx.fillRect(px, py, 1.6, 1.6);
      }
    }
    if (quality < 2 && theme.post.vignette > 0) {
      ctx.drawImage(this.vignetteFor(W, H, theme), 0, 0);
    }
    if (quality === 0 && theme.post.grain > 0) {
      ctx.save();
      ctx.globalAlpha = theme.post.grain * 0.6;
      const off = (Math.floor(timeMs / 120) % 3) - 1;
      ctx.drawImage(this.grainTileFor(), off, off, W, H);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    this.stats.framesDrawn++;
  }

  /** U8 wall spill: one soft glow sprite per tower, sized to the lit text
   *  on that tower and weighted by its brightness, added onto the wall
   *  (clipped to the tower) before the windows are drawn over it. */
  private drawWallSpill(ctx: any, frame: FrameResult, geom: SceneGeom, theme: Theme, bloom: number): void {
    const level = ART_DIRECTION[theme.id].wallSpill;
    if (level <= 0) return;
    const boxes = new Map<string, { minX: number; minY: number; maxX: number; maxY: number; sum: number; n: number; color: string }>();
    for (const [key, fw] of frame.lit) {
      if (!fw.isText) continue;
      const g = geom.winGeom.get(key);
      if (!g) continue;
      const id = key.slice(0, key.indexOf(":"));
      const b = boxes.get(id);
      if (!b) boxes.set(id, { minX: g.x, minY: g.y, maxX: g.x + g.w, maxY: g.y + g.h, sum: Math.min(1, fw.brightness), n: 1, color: fw.color });
      else {
        b.minX = Math.min(b.minX, g.x); b.minY = Math.min(b.minY, g.y);
        b.maxX = Math.max(b.maxX, g.x + g.w); b.maxY = Math.max(b.maxY, g.y + g.h);
        b.sum += Math.min(1, fw.brightness); b.n++;
      }
    }
    if (!boxes.size) return;
    const prev = ctx.globalCompositeOperation ?? "source-over";
    // A soft reflected tint, not additive exposure on the facade.
    ctx.globalCompositeOperation = "source-over";
    for (const [id, b] of boxes) {
      const rect = geom.buildingRects.get(id);
      if (!rect || b.n < SPILL_MIN_WINDOWS) continue;
      // Light grows with how much of the letter is lit (a faint stroke
      // spills little), saturating around a full glyph.
      const amount = Math.min(1, b.sum / 40) * (b.sum / b.n);
      const a = level * amount * (0.6 + 0.4 * Math.min(1, bloom));
      if (a <= 0.005) continue;
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const rw = Math.max(b.maxX - b.minX, rect.w * 0.5) * 1.9;
      const rh = Math.max(b.maxY - b.minY, rect.w * 0.5) * 1.9;
      const clip = typeof ctx.clip === "function" && typeof ctx.rect === "function";
      if (clip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rect.x, rect.top, rect.w, rect.h);
        ctx.clip();
      }
      ctx.globalAlpha = a;
      ctx.drawImage(this.glowFor(windowLightColor(b.color)), cx - rw / 2, cy - rh / 2, rw, rh);
      if (clip) ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = prev;
  }

  private drawLitWindows(
    ctx: any,
    frame: FrameResult,
    geom: SceneGeom,
    quality: 0 | 1 | 2,
    bloom: number,
  ): void {
    for (const [key, fw] of frame.lit) {
      const g = geom.winGeom.get(key);
      if (!g) continue;
      if (fw.isText) {
        const color = windowLightColor(fw.color);
        // §8.1: glow sprite (local halo) + colored body (soft edge) +
        // white-hot core. Brightness is capped by construction (<=1), so
        // text reads clearly without blowing out.
        if (quality < 2 && bloom > 0) {
          // Glow scale follows the window WIDTH (the horizontal pitch is
          // what separates strokes; scaling by height merges them).
          // U8: a wider, fuller halo so lit text clearly outshines the city.
          const gs = g.w * (quality === 0 ? 3.7 : 2.7) * (0.55 + 0.65 * bloom);
          ctx.globalAlpha = Math.min(1, fw.brightness) * TEXT_GLOW_ALPHA;
          ctx.drawImage(this.glowFor(color), g.x + g.w / 2 - gs / 2, g.y + g.h / 2 - gs / 2, gs, gs);
        }
        ctx.globalAlpha = Math.min(1, fw.brightness);
        ctx.fillStyle = color;
        ctx.fillRect(g.x, g.y, g.w, g.h);
        ctx.globalAlpha = Math.min(1, fw.brightness) * 0.38;
        ctx.fillStyle = "#f5f5f5";
        const iw = g.w * 0.44;
        const ih = g.h * 0.44;
        ctx.fillRect(g.x + (g.w - iw) / 2, g.y + (g.h - ih) / 2, iw, ih);
      } else {
        ctx.globalAlpha = fw.brightness * 0.75;
        ctx.fillStyle = fw.color;
        ctx.fillRect(g.x, g.y, g.w, g.h);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Light bloom, part 1: the lit message actually EMITS light. Every lit
   *  window (and, below the horizon, its broken light pillar on the water)
   *  is painted into a quarter-size buffer, which is halved twice with
   *  bilinear filtering — a cheap, portable wide blur (no ctx.filter, which
   *  Safari lacks). Black is the identity of additive blending, so the
   *  buffers need no alpha. Purely a function of (frame, camera, time):
   *  exports stay frame-exact. Composited by compositeLightBloom. */
  private buildLightBloom(
    frame: FrameResult,
    geom: SceneGeom,
    theme: Theme,
    quality: 0 | 1 | 2,
    bloom: number,
    cam: CameraTransform,
    timeMs: number,
    seedPhase: number,
  ): LightBloom | null {
    if (!frame.textCount) return null;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const horizon = geom.horizon;
    const levels = quality === 0 ? 3 : 2;
    const key = `${W}x${H}|${levels}`;
    if (!this.bloomBufs || this.bloomBufs.key !== key) {
      const bufs: CanvasLike[] = [];
      for (let i = 0; i < levels; i++) {
        const d = 4 << i;
        bufs.push(createCanvas(Math.max(1, Math.ceil(W / d)), Math.max(1, Math.ceil(H / d))));
      }
      // + the accumulation target the tiers are folded into
      bufs.push(createCanvas(bufs[0]!.width, bufs[0]!.height));
      this.bloomBufs = { key, bufs };
    }
    const bufs = this.bloomBufs.bufs;
    const base = bufs[0]!;
    const a: any = base.getContext("2d");
    if (!a || typeof a.setTransform !== "function") return null;
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.globalCompositeOperation = "source-over";
    a.globalAlpha = 1;
    a.fillStyle = "#000";
    a.fillRect(0, 0, base.width, base.height);
    a.scale(base.width / W, base.height / H);

    // Facade: the message windows only (ambient light stays local, which
    // also lets the composite touch just the region that actually glows).
    a.save();
    this.applyLayer(a, cam, PARALLAX.display, W, horizon);
    let textSum = 0;
    let style = "";
    const tb = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const [k, fw] of frame.lit) {
      const g = geom.winGeom.get(k);
      if (!g) continue;
      if (fw.isText && fw.brightness > 0.01) {
        const b = Math.min(1, fw.brightness);
        textSum += b;
        if (g.x < tb.minX) tb.minX = g.x;
        if (g.x + g.w > tb.maxX) tb.maxX = g.x + g.w;
        if (g.y < tb.minY) tb.minY = g.y;
        if (g.y + g.h > tb.maxY) tb.maxY = g.y + g.h;
        a.globalAlpha = b;
        // Parsing a colour string per fill dominated this pass: set it only
        // when it changes (text windows share one colour).
        if (fw.color !== style) { style = fw.color; a.fillStyle = windowLightColor(style); }
        a.fillRect(g.x, g.y, g.w, g.h);
      }
    }
    a.restore();

    // Water: each lit text window throws a broken, swaying pillar of light
    // down the water — the classic night-harbour streak.
    const strength = theme.water.reflectionAlpha / 0.5;
    if (textSum > 0 && strength > 0) {
      a.save();
      this.applyLayer(a, cam, PARALLAX.water, W, horizon);
      style = "";
      this.forEachPillarDash(frame, geom, theme, timeMs, seedPhase, (_g, fw, x, y, w, h, depth, glint) => {
        a.globalAlpha = Math.min(1, Math.min(1, fw.brightness) * strength * (1 - depth * 0.85) * glint);
        if (fw.color !== style) { style = fw.color; a.fillStyle = windowLightColor(style); }
        a.fillRect(x, y, w, h);
      });
      a.restore();
    }
    a.globalAlpha = 1;

    // Halve twice: each step averages 2×2 texels — no aliasing shimmer.
    for (let i = 1; i < levels; i++) {
      const d: any = bufs[i]!.getContext("2d");
      if (!d) return null;
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalAlpha = 1;
      d.globalCompositeOperation = "source-over";
      d.imageSmoothingEnabled = true;
      d.drawImage(bufs[i - 1]!, 0, 0, bufs[i]!.width, bufs[i]!.height);
    }
    // Fold the tiers into one quarter-size image (tight core glow + medium
    // halo + wide atmospheric bloom; the wide tier grows with how much of
    // the message is lit), so the frame pays for ONE full-size additive
    // blit per region instead of one per tier.
    const fill = Math.min(1, textSum / 120);
    const acc = bufs[levels]!;
    const c: any = acc.getContext("2d");
    if (!c) return null;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.fillStyle = "#000";
    c.fillRect(0, 0, acc.width, acc.height);
    c.globalCompositeOperation = "lighter";
    c.imageSmoothingEnabled = true;
    const weights = [0.2, 0.5, 0.75 + 0.55 * fill];
    for (let i = 0; i < levels; i++) {
      c.globalAlpha = Math.min(1, weights[i]! * bloom);
      c.drawImage(bufs[i]!, 0, 0, acc.width, acc.height);
    }
    // Light dome: a lit sentence warms the night air around the skyline —
    // a broad, low ellipse of the theme's glow colour, in the display
    // layer. Drawn at quarter size: a full-frame gradient fill per frame
    // was the costliest single step on software-rasterised canvases.
    if (textSum > 0 && typeof c.createRadialGradient === "function") {
      c.save();
      c.scale(acc.width / W, acc.height / H);
      this.applyLayer(c, cam, PARALLAX.display, W, horizon);
      const rx = Math.max(tb.maxX - tb.minX, H * 0.3) * 0.95;
      const ry = Math.max(tb.maxY - tb.minY, H * 0.2) * 1.6;
      const [gr, gg, gb] = hexToRgb(theme.glowColor);
      const dome = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      const peak = Math.min(0.3, 0.07 + 0.16 * fill) * Math.min(1.2, bloom);
      dome.addColorStop(0, `rgba(${gr},${gg},${gb},${peak.toFixed(3)})`);
      dome.addColorStop(0.45, `rgba(${gr},${gg},${gb},${(peak * 0.35).toFixed(3)})`);
      dome.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
      c.translate((tb.minX + tb.maxX) / 2, (tb.minY + tb.maxY) / 2);
      c.scale(rx, ry);
      c.globalAlpha = 1;
      c.fillStyle = dome;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    // The only part of the buffer that can be non-black: text + blur reach,
    // the dome and (below the horizon) the pillars. Blitting just that
    // region keeps the full-size additive pass proportional to the light.
    let region: LightBloom["region"] = null;
    if (textSum > 0) {
      const margin = 48;
      const rx = Math.max(tb.maxX - tb.minX, H * 0.3) * 0.95;
      const ry = Math.max(tb.maxY - tb.minY, H * 0.2) * 1.6;
      const cx = (tb.minX + tb.maxX) / 2;
      const cy = (tb.minY + tb.maxY) / 2;
      const world: Bounds = {
        minX: Math.min(tb.minX - margin, cx - rx),
        maxX: Math.max(tb.maxX + margin, cx + rx),
        minY: Math.min(tb.minY - margin, cy - ry),
        maxY: Math.max(cy + ry, strength > 0 ? H : tb.maxY + margin),
      };
      const scr = transformBounds(world, layerTransform(cam, PARALLAX.display, W, H), W / 2, horizon);
      const kx = acc.width / W;
      const ky = acc.height / H;
      const sx = Math.max(0, Math.floor(scr.minX * kx) - 1);
      const sy = Math.max(0, Math.floor(scr.minY * ky) - 1);
      const ex = Math.min(acc.width, Math.ceil(scr.maxX * kx) + 1);
      const ey = Math.min(acc.height, Math.ceil(scr.maxY * ky) + 1);
      if (ex > sx && ey > sy) region = { sx, sy, sw: ex - sx, sh: ey - sy };
    }
    return { image: acc, frame, textSum, fill, region };
  }

  /** Walk the dashes of every text window's water pillar (closed form in
   *  time): dashes break with depth, sway wider and fade as they near. */
  private forEachPillarDash(
    frame: FrameResult,
    geom: SceneGeom,
    theme: Theme,
    timeMs: number,
    seedPhase: number,
    draw: (g: ScreenWin, fw: FrameWindow, x: number, y: number, w: number, h: number, depth: number, glint: number, crest: number) => void,
  ): void {
    const H = this.canvas.height;
    const horizon = geom.horizon;
    const band = H - horizon;
    const squash = theme.water.squash;
    // One pillar per lit facade COLUMN (a column's mirrored lights merge
    // into a single streak on real water): it starts under the column's
    // lowest lit window and reaches past its highest one's mirror image.
    const cols = new Map<string, { g: ScreenWin; top: number; fw: FrameWindow; n: number }>();
    for (const [k, fw] of frame.lit) {
      if (!fw.isText) continue;
      const g = geom.winGeom.get(k);
      if (!g) continue;
      const ck = k.slice(0, k.indexOf(":")) + ":" + k.slice(k.lastIndexOf(":") + 1);
      const c = cols.get(ck);
      if (!c) cols.set(ck, { g, top: g.y, fw, n: 1 });
      else {
        c.n++;
        if (g.y + g.h > c.g.y + c.g.h) c.g = g;
        if (g.y < c.top) c.top = g.y;
        if (fw.brightness > c.fw.brightness) c.fw = fw;
      }
    }
    for (const { g, top, fw: brightest, n } of cols.values()) {
      const fw: FrameWindow = { ...brightest, brightness: brightest.brightness * Math.min(1, 0.75 + 0.08 * n) };
      const y0 = horizon + (horizon - (g.y + g.h)) * squash;
      const dash = Math.max(1, g.h * squash);
      const span = (g.y + g.h - top) * squash;
      const reach = Math.min(band * 0.9, Math.max(dash * 14, span + dash * 6));
      for (let d = 0; d < reach; d += dash * 1.3) {
        const depth = d / reach;
        const y = y0 + d;
        const sway = Math.sin(timeMs / 760 + y * 0.11 + seedPhase) * g.w * (0.35 + depth * 0.9);
        const crest = Math.sin(timeMs / 430 - y * 0.19 + g.x * 0.05 + seedPhase);
        const glint = 0.6 + 0.4 * Math.max(0, crest);
        const w = g.w * (1.1 + depth * 0.8);
        draw(g, fw, g.x + g.w / 2 - w / 2 + sway, y, w, dash * 1.1, depth, glint, crest);
      }
    }
  }

  /** Light bloom, part 2: add the folded bloom onto the frame. The sky
   *  half runs BEFORE the lit windows are drawn, so their opaque bodies sit
   *  on top of the halo — light spills around each window but never clips
   *  its centre to flat white. The water half runs after the reflection
   *  pass, so the pillars ride on top of the mirrored city. */
  private compositeLightBloom(ctx: any, lb: LightBloom, half: "sky" | "water", cam: CameraTransform, horizon: number): void {
    const region = lb.region;
    if (!region) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const kx = W / lb.image.width;
    const ky = H / lb.image.height;
    // Split the source rect at the screen horizon (display and water share
    // one parallax factor): no clip needed, each texel row is added once.
    const split = Math.round((horizon + layerTransform(cam, PARALLAX.display, W, H).ty) / ky);
    const top = half === "sky" ? region.sy : Math.max(region.sy, split);
    const bottom = half === "sky" ? Math.min(region.sy + region.sh, split) : region.sy + region.sh;
    if (bottom <= top) return;
    const r = { sx: region.sx, sy: top, sw: region.sw, sh: bottom - top };
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1;
    ctx.drawImage(lb.image, r.sx, r.sy, r.sw, r.sh, r.sx * kx, r.sy * ky, r.sw * kx, r.sh * ky);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Crisp specular glints riding the water pillars: the bright crests of
   *  the same travelling wave, a near-white sparkle the eye catches first.
   *  Drawn after the reflection pass (quality 0 only). */
  private drawWaterGlints(
    ctx: any,
    lb: LightBloom,
    geom: SceneGeom,
    theme: Theme,
    cam: CameraTransform,
    timeMs: number,
    seedPhase: number,
  ): void {
    const strength = theme.water.reflectionAlpha / 0.5;
    if (lb.textSum <= 0 || strength <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    this.applyLayer(ctx, cam, PARALLAX.water, this.canvas.width, geom.horizon);
    ctx.fillStyle = SHIMMER_COLOR;
    this.forEachPillarDash(lb.frame, geom, theme, timeMs, seedPhase, (_g, fw, x, y, w, h, depth, _glint, crest) => {
      if (crest < 0.82) return;
      const gw = w * 0.6 * (crest - 0.6) * 2.5;
      ctx.globalAlpha = Math.min(1, Math.min(1, fw.brightness) * Math.min(1.2, strength) * 0.6 * (1 - depth));
      ctx.fillRect(x + w / 2 - gw / 2, y + h * 0.3, gw, Math.max(0.6, h * 0.4));
    });
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** World (y up) → screen; mirrored about the horizon for reflections. */
  private fwPoint(geom: SceneGeom, x: number, y: number, mirror: boolean, squash: number): [number, number] {
    const sy = geom.horizon - y * geom.scaleY;
    return [x * geom.scaleX, mirror ? geom.horizon + (geom.horizon - sy) * squash : sy];
  }

  private drawFireworkSparks(
    ctx: any,
    fw: NonNullable<FrameResult["firework"]>,
    geom: SceneGeom,
    quality: 0 | 1 | 2,
    bloom: number,
    mirror: boolean,
    squash = 1,
    strength = 1,
    timeMs = 0,
  ): void {
    const pitch = Math.max(0.8, fw.pitchY * geom.scaleY);
    const glowScale = quality === 0 ? 2.6 : quality === 1 ? 1.9 : 0;
    const sprite = glowScale > 0 && bloom > 0 ? this.glowFor(fw.color) : null;
    const k = mirror ? 0.5 * strength : 1;
    const draw = (sp: { x: number; y: number; a: number; r: number }, hot: boolean) => {
      if (sp.a <= 0.01) return;
      let [x, y] = this.fwPoint(geom, sp.x, sp.y, mirror, squash);
      if (mirror) {
        if (y < geom.horizon) return;
        x += Math.sin(timeMs / 620 + x * 0.045) * 1.2;
      }
      const a = Math.min(1, sp.a) * k;
      if (sprite) {
        const gs = pitch * glowScale * sp.r * (0.55 + 0.65 * bloom);
        ctx.globalAlpha = a * 0.7;
        ctx.drawImage(sprite, x - gs / 2, y - gs / 2, gs, gs);
      }
      // Formed dots are drawn large enough to read as strokes, not dust.
      const c = Math.max(0.8, pitch * 0.58 * sp.r);
      const ch = mirror ? Math.max(0.6, c * squash) : c;
      ctx.globalAlpha = a;
      ctx.fillStyle = fw.color;
      ctx.fillRect(x - c / 2, y - ch / 2, c, ch);
      if (hot) {
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - c / 4, y - ch / 4, c / 2, ch / 2);
      }
    };
    for (const sp of fw.rockets) draw(sp, true);
    for (const sp of fw.sparks) draw(sp, sp.r >= 1);
    ctx.globalAlpha = 1;
  }

  private drawFireworkFlash(
    ctx: any,
    fw: NonNullable<FrameResult["firework"]>,
    geom: SceneGeom,
    mirror: boolean,
    squash = 1,
    strength = 1,
  ): void {
    if (!fw.flashes.length) return;
    const sprite = this.glowFor(fw.color);
    const prev = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = "lighter";
    for (const f of fw.flashes) {
      const [x, y] = this.fwPoint(geom, f.x, f.y, mirror, squash);
      const r = Math.max(4, f.r * geom.scaleX);
      ctx.globalAlpha = Math.min(1, f.a) * (mirror ? 0.3 * strength : 0.55);
      ctx.drawImage(sprite, x - r, y - r * (mirror ? squash : 1), r * 2, r * 2 * (mirror ? squash : 1));
      // hot core of the burst
      const core = r * 0.09;
      ctx.globalAlpha = Math.min(1, f.a * f.a) * (mirror ? 0.3 : 0.7);
      ctx.drawImage(this.glowFor("#ffffff"), x - core, y - core, core * 2, core * 2);
    }
    ctx.globalAlpha = 1;
    if (prev !== undefined) ctx.globalCompositeOperation = prev;
  }

  private drawReflection(
    ctx: any,
    city: City,
    frame: FrameResult,
    geom: SceneGeom,
    theme: Theme,
    quality: 0 | 1 | 2,
    bloom: number,
    cam: CameraTransform,
    timeMs: number,
    field: WeatherField,
  ): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const horizon = geom.horizon;
    const squash = theme.water.squash;
    // Theme reflection strength relative to the calibrated mid value 0.5:
    // harbor water reflects richer, noir water barely does (§9).
    const strength = theme.water.reflectionAlpha / 0.5;
    const seedPhase = (city.seed % 7) * 0.9;
    ctx.save();
    this.applyLayer(ctx, cam, PARALLAX.water, W, horizon);
    // U7: the firework reflects first, so mirrored towers stand in front.
    if (frame.firework) {
      ctx.save();
      ctx.globalAlpha = 1;
      this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, true, squash, strength, timeMs);
      this.drawFireworkFlash(ctx, frame.firework, geom, true, squash, strength);
      ctx.restore();
    }
    // Mirrored structure in two passes (§8.5 blur approximation via layered
    // alpha offsets: a sharp pass + a vertically smeared pass). Both are
    // 3-arg drawImage calls of the cached structure layer.
    if (this.structureCache) {
      for (const [alpha, smear] of [[0.35, 0], [0.18, 1.5]] as const) {
        ctx.save();
        ctx.globalAlpha = alpha * strength;
        ctx.translate(0, horizon * (1 + squash) + smear);
        ctx.scale(1, -squash);
        ctx.drawImage(this.structureCache, 0, 0);
        ctx.restore();
      }
    }
    // Mirrored lit windows — drawn from THIS frame's lit map (§8.5: the
    // reflection can never drift from the facade). Per-column ripple phase
    // offsets each window vertically by its x position; vertical stretch
    // is the squash factor; fills run at 0.6× facade alpha (text) with the
    // glow at 0.55 (ratios pinned by the M2 regression suite — including
    // draws that land below the canvas edge, so no culling here).
    for (const [key, fw] of frame.lit) {
      const g = geom.winGeom.get(key);
      if (!g) continue;
      const ripple = Math.sin(timeMs / 620 + g.x * 0.045 + seedPhase) * 1.6;
      const y = horizon + (horizon - (g.y + g.h)) * squash + ripple;
      if (fw.isText) {
        const color = windowLightColor(fw.color);
        if (quality < 2 && bloom > 0) {
          const gs = g.w * (quality === 0 ? 3.3 : 2.4) * (0.55 + 0.65 * bloom);
          ctx.globalAlpha = Math.min(1, fw.brightness) * REFLECTION_GLOW_ALPHA * strength;
          ctx.drawImage(this.glowFor(color), g.x + g.w / 2 - gs / 2, y + (g.h * squash) / 2 - gs / 2, gs, gs);
        }
        ctx.globalAlpha = Math.min(1, fw.brightness) * 0.6 * strength;
        ctx.fillStyle = color;
        ctx.fillRect(g.x, y, g.w, Math.max(1, g.h * squash));
        // U8: light shimmer — a short horizontal glint sliding across the
        // mirrored letter, like the water catching it.
        if (quality === 0) {
          const s = reflectionShimmer(g.x, g.y, timeMs, seedPhase);
          if (s > 0.02) {
            const gw = g.w * (1.2 + 0.9 * s);
            const gh = Math.max(0.6, g.h * squash * 0.32);
            ctx.globalAlpha = Math.min(1, fw.brightness) * 0.5 * s * strength;
            ctx.fillStyle = SHIMMER_COLOR;
            ctx.fillRect(g.x + g.w / 2 - gw / 2, y + (g.h * squash - gh) / 2, gw, gh);
          }
        }
      } else {
        ctx.globalAlpha = fw.brightness * 0.45 * strength;
        ctx.fillStyle = fw.color;
        ctx.fillRect(g.x, y, g.w, Math.max(1, g.h * squash));
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // Brightness decay with distance (§8.5): a water-colored gradient veil
    // deepens toward the bottom of the water band, over everything the
    // reflection pass drew. (Gradient cached — M6 perf.)
    const fadeKey = `${theme.id}|${horizon}|${H}`;
    if (!this.reflectionFadeCache || this.reflectionFadeCache.key !== fadeKey) {
      const [br, bg, bb] = hexToRgb(theme.water.bottom);
      const fade = ctx.createLinearGradient(0, horizon, 0, H);
      fade.addColorStop(0, `rgba(${br},${bg},${bb},0)`);
      fade.addColorStop(1, `rgba(${br},${bg},${bb},0.52)`);
      this.reflectionFadeCache = { key: fadeKey, grad: fade };
    }
    ctx.fillStyle = this.reflectionFadeCache.grad;
    ctx.fillRect(0, horizon, W, H - horizon);
    // Water surface: broken, low-contrast glints instead of evenly
    // spaced full-width scanlines. Keep all mirrored window positions and
    // calibrated reflection alpha ratios above unchanged.
    const art = ART_DIRECTION[theme.id];
    const raining = field.kind === "light-rain" || field.kind === "heavy-rain";
    const lines = raining ? 16 : 10;
    const band = H - horizon;
    const seed = hashSeed(city.seed);
    const thickness = Math.max(0.5, H * 0.0012);
    ctx.fillStyle = `rgba(${art.waterRgb},${(raining ? 0.095 : 0.07) * art.waterDetail})`;
    for (let i = 0; i < lines; i++) {
      const v = (i + 0.6) / (lines + 1);
      const width = W * (0.035 + 0.12 * hash01(seed + i * 173)) * (0.65 + v * 0.55);
      const x = (W - width) * hash01(seed + i * 307 + 13);
      const ry = horizon + band * v + Math.sin(timeMs / 1100 + i * 1.7) * Math.min(band * 0.012, H * 0.002);
      ctx.fillRect(x, ry, width, thickness);
    }
  }

  private drawForeground(
    ctx: any,
    city: City,
    geom: SceneGeom,
    theme: Theme,
    cam: CameraTransform,
    timeMs: number,
  ): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const horizon = geom.horizon;
    const art = ART_DIRECTION[theme.id];
    const rim = Math.max(0.5, H * 0.0014);
    ctx.save();
    this.applyLayer(ctx, cam, PARALLAX.foreground, W, horizon);
    // near shore band: a dark strip along the bottom the rooftops stand on,
    // so foreground masses sit on land at the frame edge — never in open
    // water (M3 fix for the M1 "pillars in water" read).
    const rects = this.foregroundScreenRects(city);
    const shoreTop = rects.length ? Math.min(...rects.map((r) => r.y)) + H * 0.008 : H * 0.964;
    ctx.fillStyle = theme.foreground.shore;
    ctx.fillRect(-40, shoreTop, W + 80, H - shoreTop + 40);
    ctx.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * 0.55})`;
    ctx.fillRect(-40, shoreTop, W + 80, rim);
    ctx.fillStyle = theme.foreground.fill;
    city.foreground.forEach((f, i) => {
      const fx = f.x * geom.scaleX;
      const fw = f.width * geom.scaleX;
      const fh = f.height * geom.scaleY;
      const fy = H - fh;
      ctx.fillRect(fx, fy, fw, fh + 40);
      // rooftop furniture: water tank / parapet notch on some blocks
      if (i % 2 === 0) ctx.fillRect(fx + fw * 0.18, fy - fh * 0.16, fw * 0.2, fh * 0.16);
      if (i % 3 === 0) ctx.fillRect(fx + fw * 0.72, fy - fh * 0.25, rim, fh * 0.25);
      // A discreet, theme-colored window in some near silhouettes.
      ctx.fillStyle = `rgba(${art.distantLightRgb},${art.shoreLight * 0.38})`;
      if (i % 2 === 1) ctx.fillRect(fx + fw * 0.3, fy + fh * 0.4, Math.max(0.7, H * 0.003), Math.max(1, H * 0.004));
      ctx.fillStyle = theme.foreground.fill;
    });
    // street lights along the shore edge
    ctx.fillStyle = `rgba(${art.distantLightRgb},${art.shoreLight})`;
    const lamp = Math.max(0.6, H * 0.0026);
    for (const f of city.foreground) {
      const lx = (f.x + f.width * 0.5) * geom.scaleX;
      ctx.fillRect(lx, shoreTop - lamp, lamp, lamp);
    }
    void timeMs;
    ctx.restore();
  }

  private drawFog(ctx: any, field: WeatherField, W: number, H: number, passScale: number): void {
    for (const band of field.fogBands) {
      const cy = band.y * H;
      const hh = band.h * H;
      const grad = ctx.createLinearGradient(0, cy - hh / 2, 0, cy + hh / 2);
      const a = (band.alpha * passScale).toFixed(3);
      const rgb = ART_DIRECTION[this.theme.id].weatherRgb;
      grad.addColorStop(0, `rgba(${rgb},0)`);
      grad.addColorStop(0.5, `rgba(${rgb},${a})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grad;
      // A vertical gradient has no horizontal texture to drift. Paint
      // exactly once; overlapping tiles would exceed the band's alpha cap.
      ctx.fillRect(0, cy - hh / 2, W, hh);
    }
  }

  private drawWeather(
    ctx: any,
    city: City,
    field: WeatherField,
    geom: SceneGeom,
    W: number,
    H: number,
    timeMs: number,
    cam: CameraTransform,
  ): void {
    const particles = weatherParticlesAt(field, timeMs, W, H);
    if (!particles.length) return;
    // Match applyLayer's effective (possibly clamped) display transform.
    const t = layerTransform(cam, PARALLAX.display, W, H);
    const displayRects = city.buildings
      .filter((b) => b.isDisplay)
      .map((b) => {
        const r = geom.buildingRects.get(b.id)!;
        return transformBounds({ minX: r.x, minY: r.top, maxX: r.x + r.w, maxY: r.top + r.h }, t, W / 2, geom.horizon);
      });
    // Conservatively attenuate the WHOLE particle if any of its footprint
    // can touch a facade. Include the stroke/dot edge and antialias fringe;
    // an origin outside the facade does not imply a safe full-alpha stroke.
    const overDisplay = (p: (typeof particles)[number]): boolean => {
      const pad = p.radius + 1;
      const minX = p.x - p.len * 0.1 - pad;
      const maxX = p.x + pad;
      const minY = p.y - pad;
      const maxY = p.y + p.len + pad;
      return displayRects.some((r) =>
        minX <= r.maxX && maxX >= r.minX && minY <= r.maxY && maxY >= r.minY);
    };
    const isRain = field.kind === "light-rain" || field.kind === "heavy-rain";
    if (isRain && typeof ctx.stroke === "function") {
      // Pass 1: particles NOT over display buildings, at full weather alpha.
      // Pass 2: particles over display buildings — half of them skipped,
      // the rest stroked at the capped DISPLAY_WEATHER_ALPHA (§8.4), so
      // rain can never veil the text at full strength.
      ctx.lineWidth = 1;
      ctx.beginPath();
      particles.forEach((p) => {
        if (overDisplay(p)) return;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.len * 0.1, p.y + p.len);
      });
      const rainRgb = ART_DIRECTION[this.theme.id].weatherRgb;
      const density = 0.35 + 0.65 * field.intensity;
      ctx.strokeStyle = `rgba(${rainRgb},${(field.kind === "heavy-rain" ? 0.30 : 0.22) * density})`;
      ctx.stroke();
      ctx.beginPath();
      particles.forEach((p, i) => {
        if (!overDisplay(p) || i % 2 === 0) return;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.len * 0.1, p.y + p.len);
      });
      ctx.strokeStyle = `rgba(${rainRgb},${(0.22 * DISPLAY_WEATHER_ALPHA * density).toFixed(3)})`;
      ctx.stroke();
    } else {
      // snow: soft dots; over display buildings the alpha is capped (§8.4)
      for (const p of particles) {
        const over = overDisplay(p);
        ctx.globalAlpha = over ? p.alpha * DISPLAY_WEATHER_ALPHA : p.alpha;
        ctx.fillStyle = "#f4f7ff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawAviationLights(ctx: any, city: City, geom: SceneGeom, timeMs: number, theme: Theme): void {
    city.buildings.forEach((b, i) => {
      if (b.antennaHeight <= 0) return;
      const rect = geom.buildingRects.get(b.id)!;
      const ax = rect.x + rect.w / 2;
      const ay = rect.top - b.antennaHeight * geom.scaleY;
      const blink = Math.sin(timeMs / 800 + i * 1.3) > 0.55 ? 1 : 0.12; // slow blink
      ctx.globalAlpha = blink;
      ctx.fillStyle = theme.aviationColor;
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
    this.cityRef = null;
    this.bloomGradientCache = null;
    this.reflectionFadeCache = null;
    this.bloomBufs = null;
    this.glowSprites.clear();
    this.cloudSprites = null;
    this.vignetteCache = null;
    this.weatherField = null;
    this.weatherKey = "";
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
