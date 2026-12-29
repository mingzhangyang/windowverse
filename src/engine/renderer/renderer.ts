import { paintWinterTrain } from "./winterTrain";
import { AMBIENT_COLORS, cityGeometrySeed, hashSeed, mulberry32, type Building, type City } from "../city/city";
import type { MapResult } from "../mapping/mapper";
import { createCanvas, type CanvasLike } from "./canvasFactory";
import { getTheme, type Theme } from "../themes/themes";
import { ART_DIRECTION, planDistantSkyline } from "../themes/artDirection";
import { paintCinematicDepth, paintDistantLights } from "./cinematography";
import { paintAtmosphericSky, paintCelestial } from "./atmosphere";
import { spillExposure } from "./lighting";
import { localHaloCompression, localHaloLimits } from "./textOptics";
import { waterMotion, waterDepth, waterShift, reflectionBands, paintPaneSlices, paintReflectionSlices, waterVeil, paintMoonPath, paintWaterSurface, type WaterMotion } from "./water";
import {
  cameraFromLayerTransform,
  fitLayerTransformToBounds,
  layerTransform,
  layerView,
  transformBounds,
  type Bounds,
  type CameraTransform,
} from "./camera";
import {
  buildWeatherField,
  weatherParticlesAt,
  DISPLAY_WEATHER_ALPHA,
  WEATHER_DEPTHS, WEATHER_STYLES, weatherWaveForce,
  particleOverDisplay, rainStrokeWidth,
  type ParticleScreen,
  type WeatherField,
  type WeatherKind,
} from "./weather";
import type { FireworkFrame } from "./fireworks";
import { ArchitecturePainter } from "./architecturePainter";
import { harborBeamAnchor, paintHarborBeam } from "./harborBeam";
import { paintHarborQuay } from "./harborArchitecturePainter";
import { computeSceneGeometry, type SceneGeom, type ScreenWin } from "./sceneGeometry";
import { compactShoreTransform } from "./composition";
import { hash01, hexToRgb } from "./renderMath";
export { atmosphericHaze } from "./sceneGeometry";
export { airRgb } from "./architecturePainter";
import { planForeground, type ForegroundPlan } from "./foreground";
import type * as PaintingKit from "./painting/kit";
import type { ScheduleAt } from "../animation/schedule";
import { planNightLife, nightLifeKey, drawStreetLife, drawStreetStreaks, paintLampStrip, type NightLifePlan, type LampStrip } from "./nightLife";
import { repaintBand } from "./painterly";
import { STARRY_THEME, planStarrySky, paintStarrySky, paintStarryHills, paintStarryWater, drawStarPulse, planCypress, paintCypress, type StarrySky } from "./starryNight";
import { PAINTED_THEME, paintBrushSky, paintCobbles, planPaintedTrees, paintPaintedTrees, paintedTreeBounds, paintCafe, drawFallingLeaves } from "./paintedNight";
import { disableGl, glBackendModule, GlSlowFrameGuard, loadGlBackend, rendererPreference, wantsGl, type RendererBackend } from "./gl/glSupport";
import type { GlScene } from "./gl/glBackend";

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
  /** U18a: prologue bustle level (0..1) — lifts the city's glow. */
  bustle?: number;
}

/** U18a "灯火通明": the bustling prologue city. `level` 1 = fully lit;
 *  while it falls, each extra light goes out as `level` passes its own
 *  threshold (suites of a floor go dark together, a few stragglers late).
 *  `fade` (reduced motion) dims all of them together instead.
 *  As in night photographs of real skylines, office towers light whole
 *  floors in cool fluorescent white (`cool`, on `coolShare` of their
 *  floors) while homes and hotels glow warm in scattered rooms. */
export interface BustleOpts {
  level: number;
  occupancy: number;
  brightness: number;
  fade?: boolean;
  cool?: string;
  coolShare?: number;
  /** U18d: window columns per office suite (3 classic panes; more on finer panes) */
  suiteCols?: number;
}
/** U19a: mean level of an after-hours room, × the ambient scale. Lit
 *  ambient windows average ~0.48 × scale (base 0.3–0.75 × breathing), so the
 *  extra rooms keep the ambient mean — and the letter's ≥3× lead — intact. */
export const AFTER_HOURS_MEAN = 0.48;
/** Soft switch width: a lamp takes ~1/14 of the hush to go dark, not one frame. */
const BUSTLE_SOFT = 0.07;
/** Share of office floors (× occupancy) lit end to end, like a working floor. */
const FULL_FLOOR_SHARE = 0.36;
function mixHash(a: number, b: number): number {
  let x = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
const floorKeyOf = (bi: number, row: number) => Math.imul(bi + 1, 0x27d4eb2f) ^ Math.imul(row + 1, 0x165667b1);
/** Building types that read as offices (curtain walls, grids, bands). */
export const OFFICE_TYPES: ReadonlySet<string> = new Set(["modern-glass", "office", "twin", "stepped", "tower", "futuristic"]);
/** Extra-light level of one window (0..1) at a bustle level. Pure. */
export function bustleWeight(bi: number, row: number, col: number, lit: boolean, opts: BustleOpts, office = false): number {
  if (opts.level <= 0) return 0;
  const floorKey = floorKeyOf(bi, row);
  const suiteKey = floorKey ^ Math.imul(Math.floor(col / (opts.suiteCols ?? 3)) + 1, 0x1b873593);
  const winKey = suiteKey ^ Math.imul(col + 1, 0x61c88647);
  const fullFloor = office && mixHash(floorKey, 31) < FULL_FLOOR_SHARE * opts.occupancy;
  if (fullFloor) {
    if (!lit && mixHash(winKey, 17) < 0.04) return 0;
  } else if (!lit) {
    // Busy floors hold more lit suites; a few panes in a lit suite stay dark.
    const busy = 0.4 + 1.2 * mixHash(floorKey, 11);
    if (mixHash(suiteKey, 13) >= opts.occupancy * busy || mixHash(winKey, 17) < 0.12) return 0;
  }
  if (opts.fade) return opts.level;
  // Thresholds span [0, 1 − SOFT): fully on at level 1, fully off at 0.
  // A working floor is switched off as one; rooms and suites one by one.
  const order = fullFloor
    ? 0.9 * mixHash(floorKey, 37) + 0.1 * mixHash(winKey, 23)
    : 0.62 * mixHash(suiteKey, 19) + 0.38 * mixHash(winKey, 23);
  const threshold = (1 - BUSTLE_SOFT) * order;
  return Math.max(0, Math.min(1, (opts.level - threshold) / BUSTLE_SOFT));
}
/** Level of an extra light at full bustle (seeded per window). */
function bustleBrightness(bi: number, row: number, col: number, opts: BustleOpts): number {
  const key = floorKeyOf(bi, row) ^ Math.imul(col + 1, 0x61c88647);
  // Up to 1.2: ambient panes draw at 0.75 × brightness, so a busy room
  // reaches ~0.9 alpha — lit glass should read as light, not as paint.
  return opts.brightness * (0.8 + 0.4 * mixHash(key, 29));
}
/** Cool office light for this floor, or null for the window's warm colour. */
function bustleCool(bi: number, row: number, office: boolean, opts: BustleOpts): string | null {
  if (!opts.cool || !opts.coolShare) return null;
  const share = office ? opts.coolShare : opts.coolShare * 0.25;
  return mixHash(floorKeyOf(bi, row), 41) < share ? opts.cool : null;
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
  opts: {
    ambientScale?: number; textColor?: string; ambientPalette?: readonly string[]; bustle?: BustleOpts;
    /** U19a "the city keeps living": after-hours suites that stay lit on the
     *  mid-ground towers (never on the message towers) through the letter.
     *  Same seeded suites as the bustle, at a lower `level`, so the prologue
     *  dims into them instead of switching the skyline off. */
    cityLights?: BustleOpts;
  } = {},
): FrameResult {
  const ambientScale = opts.ambientScale ?? 0.55;
  const textColor = opts.textColor ?? "#ffe9b0";
  const cityLights = opts.cityLights && opts.cityLights.level > 0 && opts.cityLights.brightness > 0 ? opts.cityLights : null;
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
  const bustle = opts.bustle && opts.bustle.level > 0 ? opts.bustle : null;
  for (let bi = 0; bi < city.buildings.length; bi++) {
    const b = city.buildings[bi]!;
    const office = OFFICE_TYPES.has(b.type);
    for (const win of b.windows) {
      total++;
      const key = `${b.id}:${win.row}:${win.col}`;
      if (lit.has(key)) continue; // text wins over ambient on the same window
      let v =
        ambientBrightnessAt(win.baseBrightness, win.ambientSeed, win.ambientPeriodSec, win.ambientPhase, timeMs) *
        ambientScale;
      let bustleColor: string | null = null;
      if (bustle) {
        const w = bustleWeight(bi, win.row, win.col, win.baseBrightness > 0, bustle, office);
        if (w > 0) {
          // Only extra lights take the office colour: they fade out fully,
          // so a window never changes hue while it stays lit. Fluorescent
          // office floors are the brightest light in the skyline.
          if (win.baseBrightness <= 0) bustleColor = bustleCool(bi, win.row, office, bustle);
          const level = bustleBrightness(bi, win.row, win.col, bustle) * (bustleColor ? 1.15 : 1);
          v = Math.max(v, v + (level - v) * w);
        }
      }
      if (cityLights && !b.isDisplay) {
        // The after-hours suites are a subset of the bustle's (same seeded
        // thresholds, lower level): a lit room dims, it never changes hue.
        const w = bustleWeight(bi, win.row, win.col, win.baseBrightness > 0, cityLights, office);
        if (w > 0) {
          const cool = win.baseBrightness <= 0 ? bustleCool(bi, win.row, office, cityLights) : null;
          const level = bustleBrightness(bi, win.row, win.col, cityLights) * w;
          if (level > v) {
            v = level;
            if (cool) bustleColor = cool;
          }
        }
      }
      if (v > 0.01) {
        // Theme ambient palette (§9): remap the city's seeded ambient color
        // through the theme palette by its index in AMBIENT_COLORS.
        let color = win.color;
        if (bustleColor) color = bustleColor;
        else if (opts.ambientPalette && opts.ambientPalette.length) {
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
    ...(bustle ? { bustle: bustle.level } : {}),
  };
}

/** U19a · lit rooms read as light. A hushed city drew its ambient panes at
 *  alpha ≈ 0.07 — below what the eye picks out — so the skyline went dead
 *  behind the letter. Rooms on mid-ground towers below `ROOM_KNEE` follow a
 *  perceptual tone curve (a dim room is still a visible room); at and above
 *  the knee, and everywhere on the message towers, the pane draws exactly
 *  as before. The FrameResult brightness (and the letter's ≥3× lead) is
 *  untouched: this only maps a level to screen alpha. */
export const ROOM_KNEE = 0.7;
const ROOM_GAMMA = 0.42;
export function ambientPaneAlpha(brightness: number, fade: number, room: boolean | undefined): number {
  const b = Math.max(0, brightness);
  const v = room && b < ROOM_KNEE ? ROOM_KNEE * Math.pow(b / ROOM_KNEE, ROOM_GAMMA) : b;
  return Math.min(1, v * 0.75 * fade);
}
/** A room's ceiling light: the pane colour lifted toward warm white. */
const ceilingColors = new Map<string, string>();
function ceilingColor(color: string): string {
  let c = ceilingColors.get(color);
  if (!c) {
    if (ceilingColors.size > 64) ceilingColors.clear();
    const [r, g, b] = hexToRgb(color.startsWith("#") ? color : "#ffd9a0");
    c = `rgb(${Math.round(r + (255 - r) * 0.55)},${Math.round(g + (250 - g) * 0.55)},${Math.round(b + (238 - b) * 0.55)})`;
    ceilingColors.set(color, c);
  }
  return c;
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
/** Global backing-store ceiling for the stage canvas (2 × 1920×1080).
 *  The old 1080p ceiling made a typical 2× desktop editor stage draw at
 *  ~1.73× and be stretched by the browser — a non-integer resample that
 *  softened every hairline and pane edge. At this ceiling the common
 *  editor/player stages get their full 2× density. Note QualityScaler
 *  sheds per-frame effects (glow, reflection, particles, post) but does
 *  not shrink this backing store, so the larger store's fill cost stays
 *  on slow devices; confirm frame rates on real high-DPR hardware. */
export const MAX_CANVAS_PIXELS = 14_745_600;
/** Art first (U18c): the stage renders at the device's own density up to
 *  3× (phones) and up to a 5K-class backing store (5120×2880) for
 *  fullscreen on large high-DPR displays. It was 2× and 4.1 MP. Every
 *  canvas, the supersampled caches included, stays under iOS Safari's
 *  per-canvas area limit (`CANVAS_AREA_LIMIT`). */
export const STAGE_DPR_CAP = 3;
/** iOS Safari refuses canvases larger than 4096×4096 (16,777,216 px). */
export const CANVAS_AREA_LIMIT = 16_000_000;

export function fitCanvasSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  dprCap = STAGE_DPR_CAP,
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
    // Art first: shed effects only when frames are really slow (< ~30 fps,
    // sustained); climb back as soon as there is comfortable headroom.
    if (this.ema > 34) {
      this.slowStreak++;
      this.fastStreak = 0;
    } else if (this.ema < 18) {
      this.fastStreak++;
      this.slowStreak = 0;
    } else {
      this.slowStreak = 0;
      this.fastStreak = 0;
    }
    if (this.slowStreak >= 45 && this.level < 2) {
      this.level = (this.level + 1) as 0 | 1 | 2;
      this.slowStreak = 0;
    } else if (this.fastStreak >= 60 && this.level > 0) {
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
/** Coarse cache key; a new City with this same key must also match its structure. */
/** Facade sharpness: the cached architecture is painted at up to 2× and
 *  scaled down by the camera each frame. A 1× cache under a 1.00–1.07
 *  camera zoom was resampled every frame and lost ~30% of its fine detail
 *  (pane edges, trim, hairlines). The budget (the per-canvas area limit)
 *  bounds the cache: stages up to 4 MP get 2×; larger ones scale down
 *  toward 1× (no supersample below 1.25×). */
export const STRUCTURE_SUPERSAMPLE_BUDGET = CANVAS_AREA_LIMIT;
export function structureSupersample(W: number, H: number): number {
  const k = Math.min(2, Math.sqrt(STRUCTURE_SUPERSAMPLE_BUDGET / Math.max(1, W * H)));
  return k >= 1.25 ? k : 1;
}

export function structureCacheKey(city: City, w: number, h: number, theme: string): string {
  return `struct|${city.seed}|${city.layout}|${city.worldWidth}x${city.worldHeight}|${city.buildings.length}|${w}x${h}|${theme}`;
}

/** Peak strength of the city's glow on the sky, at the skyline. */
const citySkyGlowAlpha = (theme: Theme) => theme.id === "minimal-noir" ? 0.07 : 0.16;

/** Stage rows that can hold painted architecture. Crowns, masts and roof
 *  signs rise above a tower's plain rectangle (at most ~11% of the frame in
 *  the smallest covers), painterly edges reach a few pixels under the ground
 *  line; both margins are wider than that. Everything outside is transparent
 *  in the structure layer, so the frame does not pay to composite it. */
export function structureRows(city: City, geom: SceneGeom, H: number): { top: number; bottom: number } {
  let top = geom.horizon;
  for (const b of city.buildings) {
    const rect = geom.buildingRects.get(b.id);
    if (rect) top = Math.min(top, rect.top - Math.max(0, b.antennaHeight) * geom.scaleY);
  }
  return {
    top: Math.max(0, Math.floor(top - H * 0.1 - 8)),
    bottom: Math.min(H, Math.ceil(geom.horizon + H * 0.02 + 8)),
  };
}

/** Compare the deterministic architecture and actual window geometry, not
 * animated brightness. Only needed when a new City collides on the coarse
 * key, so neither fresh exports nor the per-frame path scan the windows. */
function sameCityStructure(a: City, b: City): boolean {
  if (a.buildings.length !== b.buildings.length || JSON.stringify(a.foreground) !== JSON.stringify(b.foreground)) return false;
  return a.buildings.every((building, index) => {
    const { windows: aw, ...architectureA } = building;
    const { windows: bw, ...architectureB } = b.buildings[index]!;
    if (JSON.stringify(architectureA) !== JSON.stringify(architectureB) || aw.length !== bw.length) return false;
    return aw.every((win, i) => {
      const other = bw[i]!;
      return win.row === other.row && win.col === other.col && win.x === other.x && win.y === other.y &&
        win.width === other.width && win.height === other.height;
    });
  });
}

/** "r,g,b" → "#rrggbb" (the glow-sprite cache is keyed by hex colour). */
function rgbHex(rgb: string): string {
  return "#" + rgb.split(",").map((v) => Math.max(0, Math.min(255, Number(v) | 0)).toString(16).padStart(2, "0")).join("");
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

/** Facade clarity: the lit pane's own halo. Same reach as the shared glow
 *  sprite, but its energy sits close to the pane and falls to a long, faint
 *  tail: the old profile kept 38% alpha at 30% radius, which filled the gap
 *  between neighbouring panes and melted strokes into blobs. A hard core
 *  and soft air read as sharper text with the same perceived glow. */
export function makePaneHaloSprite(size = 96, color = "#ffd98a"): CanvasLike {
  const c = createCanvas(size, size);
  const ctx = c.getContext("2d");
  const [r, g, b] = hexToRgb(color);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
  grad.addColorStop(0.14, `rgba(${r},${g},${b},0.5)`);
  grad.addColorStop(0.3, `rgba(${r},${g},${b},0.17)`);
  grad.addColorStop(0.6, `rgba(${r},${g},${b},0.05)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

interface LightBloom {
  /** quarter-size image of all bloom tiers, folded together */
  image: CanvasLike;
  /** Full-quality crest rectangles, computed during the same frame's pillar pass. */
  waterGlints: [x: number, y: number, w: number, h: number, alpha: number][];
  textSum: number;
  /** 0..1: how much of a full sentence is lit (drives the wide tier) */
  fill: number;
  /** texels of `image` that can hold light (null = nothing to add) */
  region: { sx: number; sy: number; sw: number; sh: number } | null;
}
export interface RenderFrameOpts {
  timeMs?: number;
  quality?: 0 | 1 | 2;
  /** legacy single-axis zoom (M1 tests) — mapped to a camera transform */
  zoom?: number;
  camera?: CameraTransform;
  /** Reserve the near shore below the projected text. */
  guardShore?: boolean;
  /** Show-wide authored bounds in city coordinates (Y up). */
  cameraEnvelope?: Bounds | null;
  /** Rows above all static letters and scroll paths, fixed for this show. */
  clearTopRows?: ReadonlyMap<string, number>;
  /** Freeze decorative time; the engine still supplies the authored live frame. */
  reducedMotion?: boolean;
  theme?: string;
  /** effective weather for this frame; null = force clear */
  weather?: { kind: WeatherKind; intensity: number } | null;
  /** where the timeline is: a painting writes the letter itself */
  at?: ScheduleAt | undefined;
  /** post bloom multiplier (theme.post.bloom × lighting.glow by the engine) */
  bloom?: number;
}

/** A cropped foreground canvas for one tall painterly piece (tree, cypress). */
interface TallPiece { canvas: CanvasLike; x0: number; y0: number }

export class CanvasRenderer {
  private readonly architecture = new ArchitecturePainter();
  private staticCache: CanvasLike | null = null;
  private staticKey = "";
  private structureCache: CanvasLike | null = null;
  /** 1× copy of a supersampled structure cache, for the (blurred) reflection. */
  private structureReflect: CanvasLike | null = null;
  /** The rows of both that hold paint; the rest is not composited. */
  private structureBand: { top: number; bottom: number } | null = null;
  private structureKey = "";
  private geom: SceneGeom | null = null;
  private cityRef: City | null = null;
  private glowSprites = new Map<string, CanvasLike>();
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
  /** Starry Night: the sky plan baked with the static layer (pulse reuses it). */
  private starrySky: StarrySky | null = null;
  private weatherKey = "";
  /** Light-bloom chain (1/4 → 1/8 → 1/16 of the frame): see buildLightBloom. */
  private bloomBufs: { key: string; bufs: CanvasLike[] } | null = null;
  themeId = "midnight-gold";
  /** result of the last camera clamp (§8.6): what was asked vs what was used */
  lastCameraClamp: { clamped: boolean; requested: CameraTransform; effective: CameraTransform } | null = null;
  stats = { staticBuilds: 0, structureBuilds: 0, framesDrawn: 0, cameraClamps: 0 };
  /** U19c: which renderer drew the last frame. */
  backend: RendererBackend = "canvas2d";
  /** U19c: the light-first WebGL2 backend, when it draws this theme. */
  private glScene: GlScene | null = null;
  /** GPU frames that stayed slow at the lowest quality */
  private readonly glSlow = new GlSlowFrameGuard();
  /** The show as a painting, when the page asks for it (./painting). */
  painting: PaintingKit.Painting | null = null;

  constructor(private canvas: CanvasLike) {}

  /** U19c: the GPU scene for this theme, or null when Canvas 2D draws it
   *  (no WebGL2, a painted theme, the user asked for 2D, the GPU path
   *  failed). Starts loading the backend if it is wanted and not loaded. */
  private gpuScene(themeId: string): GlScene | null {
    if (!wantsGl(themeId)) return null;
    if (this.glScene && (this.glScene.lost || this.glScene.destroyed)) this.glScene = null;
    if (this.glScene) return this.glScene;
    const mod = glBackendModule();
    if (!mod) {
      void loadGlBackend().then((m) => m?.prepareContext(rendererPreference() === "webgl"));
      return null;
    }
    this.glScene = mod.createGlScene();
    if (!this.glScene) void mod.prepareContext(rendererPreference() === "webgl");
    return this.glScene;
  }

  /** U19c: GPU milliseconds of a recent frame (0 when Canvas 2D draws or
   *  the GPU does not say). Fed to the quality scaler with the CPU time. */
  get gpuFrameMs(): number {
    const g = this.backend === "webgl2" ? this.glScene : null;
    if (!g) return 0;
    return Math.max(g.gpuMs ?? 0, g.gpuBusyMs);
  }

  /** Final benchmark validity poll, on the actual production scene. */
  pollGpuTimingValidity(): void {
    if (this.backend === "webgl2") this.glScene?.pollTimingValidity();
  }

  /** U19c: draw the frame with the light-first backend and copy it onto
   *  this canvas. False when the GPU could not draw it (then Canvas 2D does). */
  private drawWithGl(
    gpu: GlScene, ctx: any, city: City, frame: FrameResult, geom: SceneGeom, theme: Theme,
    quality: 0 | 1 | 2, cam: CameraTransform, field: WeatherField, bloom: number, timeMs: number,
    clearTopRows?: ReadonlyMap<string, number>,
  ): boolean {
    const W = this.canvas.width, H = this.canvas.height;
    if (typeof ctx.drawImage !== "function") return false;
    const fg = this.foregroundFor(city, geom, theme, "webgl2");
    const art = ART_DIRECTION[theme.id];
    const fgLayer = geom.compact ? compactShoreTransform(cam, W) : layerTransform(cam, PARALLAX.foreground, W, H);
    let out;
    try {
      out = gpu.render({
        city, frame, theme, timeMs, quality, clearTopRows, width: W, height: H,
        camera: cam, display: layerTransform(cam, PARALLAX.display, W, H),
        weather: field, bloom, bustle: frame.bustle ?? 0,
        foreground: {
          key: fg.key, canvas: fg.canvas, x0: fg.x0, y0: fg.y0,
          layer: fgLayer, ax: W / 2, ay: geom.compact ? H : geom.horizon,
          shoreTop: fg.plan.shoreTop,
          lamps: fg.plan.lamps.map((l) => ({ x: l.x + l.arm * H * 0.012, y: l.top + H * 0.006 })),
          lampRgb: art.distantLightRgb, shoreLight: art.shoreLight,
        },
      });
    } catch (e) {
      disableGl(`a frame failed (${e instanceof Error ? e.message : String(e)})`);
      out = null;
    }
    if (!out) {
      this.glScene?.destroy();
      this.glScene = null;
      return false;
    }
    ctx.save();
    ctx.setTransform?.(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (out.sw !== W || out.sh !== H) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    }
    ctx.drawImage(out.source, out.sx, out.sy, out.sw, out.sh, 0, 0, W, H);
    ctx.restore();
    return true;
  }

  /** U19c: the measured cost of the frame just drawn (the larger of its
   *  CPU time and the GPU's) at the quality it was drawn with. WebGL2
   *  frames that stay too slow at the lowest quality hand the show to
   *  Canvas 2D; an explicit ?renderer=webgl keeps the GPU path whatever
   *  it costs. */
  noteFrameCost(frameMs: number, quality: 0 | 1 | 2): void {
    if (this.backend !== "webgl2") { this.glSlow.reset(); return; }
    if (!this.glSlow.note(frameMs, quality) || rendererPreference() === "webgl") return;
    disableGl("frames stayed slow at the lowest quality");
    this.glSlow.reset();
    this.glScene?.destroy();
    this.glScene = null;
  }

  /** Have this show painted. False if it cannot be: the layers draw it. */
  paint(kit: typeof PaintingKit, show: PaintingKit.Subject, repaint: () => void): Promise<boolean> {
    const { width, height } = this.canvas;
    this.painting = kit.createPainting(show, getTheme(show.theme).water.band, width, height, repaint);
    return this.painting.ready;
  }

  get theme(): Theme {
    return this.cityRef?.blueprint?.theme ?? getTheme(this.themeId);
  }

  resize(w: number, h: number): void {
    this.canvas.width = w;
    this.canvas.height = h;
    this.painting?.resize(w, h);
    this.staticCache = null;
    this.structureCache = null;
    this.structureReflect = null;
    this.staticKey = "";
    this.structureKey = "";
    this.geom = null;
    this.vignetteCache = null;
    this.vignetteKey = "";
    this.grainFrame = null;
    this.citySkyGlowCache = null;
    this.backdrop = null;
    this.foregroundCache = null;
  }

  /** Build/refresh cached layers for a city. Safe to call every frame —
   *  caches are keyed and only rebuilt when seed/size/theme/city change. */
  setScene(city: City, theme = this.themeId): void {
    this.themeId = theme;
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (!W || !H) return;
    const th = city.blueprint?.theme ?? getTheme(theme);
    const cacheTheme = city.blueprint?.key ?? theme;
    // U19c: the GPU draws this theme itself; the 2D layers are only built
    // if it ever hands the show back to Canvas 2D.
    const gpu = this.gpuScene(theme) !== null || !!this.painting?.shown;
    const sKey = staticCacheKey(cityGeometrySeed(city), W, H, cacheTheme);
    if (!gpu && this.staticKey !== sKey) {
      this.staticCache = this.buildStaticLayer(city, W, H, th);
      this.staticKey = sKey;
      this.stats.staticBuilds++;
    }
    const gKey = structureCacheKey(city, W, H, cacheTheme);
    const changed = this.structureKey !== gKey ||
        (this.cityRef !== city && (!this.cityRef || !sameCityStructure(this.cityRef, city)));
    if (changed) {
      this.geom = computeSceneGeometry(city, W, H, th);
      this.structureBand = structureRows(city, this.geom, H);
      this.structureCache = null;
      this.structureReflect = null;
      // The quay plan also depends on display bounds; the coarse key can collide.
      this.foregroundCache = null;
      this.structureKey = gKey;
    }
    if (!gpu && !this.structureCache) {
      const k = structureSupersample(W, H);
      this.structureCache = this.architecture.buildStructureLayer(city, this.geom!, W, H, th, k);
      this.structureReflect = null;
      if (k !== 1) {
        const r = createCanvas(W, H);
        const rc: any = r.getContext("2d");
        if (rc && typeof rc.drawImage === "function") {
          rc.imageSmoothingEnabled = true;
          rc.imageSmoothingQuality = "high";
          const { top, bottom } = this.structureBand!;
          const { width: cw, height: ch } = this.structureCache;
          rc.drawImage(this.structureCache, 0, (top / H) * ch, cw, ((bottom - top) / H) * ch, 0, top, W, bottom - top);
          this.structureReflect = r;
        }
      }
      this.stats.structureBuilds++;
    }
    this.cityRef = city;
  }

  // -- Layer 1+2: sky, celestial, far skyline, haze, water base (static) --
  private buildStaticLayer(city: City, W: number, H: number, theme: Theme): CanvasLike {
    const sc = createCanvas(W, H);
    const s = sc.getContext("2d");
    const horizon = H * (1 - theme.water.band);
    const art = ART_DIRECTION[theme.id];
    // U14b: atmospheric field and celestial pass share the existing static cache.
    const geometrySeed = cityGeometrySeed(city);
    paintAtmosphericSky(s, geometrySeed, W, H, horizon, theme, art);
    paintCelestial(s, geometrySeed, W, H, horizon, theme);
    if (theme.id === PAINTED_THEME) paintBrushSky(s, city.seed, W, H, horizon);
    this.starrySky = theme.id === STARRY_THEME ? planStarrySky(city.seed, W, H, horizon) : null;
    if (this.starrySky) {
      paintStarrySky(s, city.seed, W, H, horizon, this.starrySky);
      paintStarryHills(s, city.seed, W, H, horizon);
    }
    // U14a: compose two receding decorative tiers and horizon mist in the static cache.
    if (!(city.blueprint && theme.silhouette)) {
      paintCinematicDepth(s, planDistantSkyline(geometrySeed, W / H, art), W, H, horizon, theme, art);
    }
    // Painterly themes: the distant skyline, too, becomes strokes.
    if (theme.id === PAINTED_THEME || theme.id === STARRY_THEME) {
      repaintBand(s, W, H, city.seed, theme.id === STARRY_THEME ? "starry" : "painted", horizon - H * 0.32, horizon, 0.3);
    }
    // water base (layer 6 base; reflections are drawn per frame)
    const water = s.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, theme.water.top);
    water.addColorStop(1, theme.water.bottom);
    s.fillStyle = water;
    s.fillRect(0, horizon, W, H - horizon);
    if (theme.id === PAINTED_THEME) paintCobbles(s, city.seed, W, H, horizon);
    if (theme.id === STARRY_THEME) paintStarryWater(s, city.seed, W, H, horizon);
    return sc;
  }

  private paneHaloFor(color: string): CanvasLike {
    const key = "pane|" + color;
    let sprite = this.glowSprites.get(key);
    if (!sprite) {
      if (this.glowSprites.size > 24) this.glowSprites.clear(); // bounded cache
      sprite = makePaneHaloSprite(96, color);
      this.glowSprites.set(key, sprite);
    }
    return sprite;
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

  /** The grain at frame size, enlarged once: stretching the small tile over
   *  the whole frame on every frame was one of its costliest steps. */
  private grainFrame: CanvasLike | null = null;
  private grainFrameFor(W: number, H: number): CanvasLike {
    if (this.grainFrame && this.grainFrame.width === W && this.grainFrame.height === H) return this.grainFrame;
    const c = createCanvas(W, H);
    c.getContext("2d").drawImage(this.grainTileFor(), 0, 0, W, H);
    this.grainFrame = c;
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
    const { scaleX, scaleY, horizon, offsetX } = this.geom;
    return {
      minX: offsetX + fw.bounds.minX * scaleX,
      maxX: offsetX + fw.bounds.maxX * scaleX,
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
    const W = this.canvas.width;
    // The near shore spans the viewport; it does not shrink with the city.
    const sx = W / city.worldWidth;
    return city.foreground.map((f) => {
      const height = f.height * this.geom!.scaleY;
      const fh = this.geom!.compact ? Math.min(height, H * 0.036) : height;
      return {
        x: f.x * sx,
        y: H - fh,
        w: f.width * sx,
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

  /** U26f: show a frame another renderer draws (the world stage) on this
   *  canvas. False, with nothing drawn, when that renderer cannot. */
  present(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => boolean): boolean {
    const ctx = this.canvas.getContext("2d") as CanvasRenderingContext2D | null;
    const { width: W, height: H } = this.canvas;
    if (!ctx || !W || !H || !draw(ctx, W, H)) return false;
    this.stats.framesDrawn++;
    return true;
  }

  cropOpening(key: string, zoom: number, glow = 1): void {
    const r = this.geom?.winGeom.get(key);
    if (!r || !this.geom || !this.lastCameraClamp || zoom <= 1) return;
    const { width: W, height: H } = this.canvas;
    const w = W / zoom, h = H / zoom;
    // Interpolate the viewport edges towards the pane, never sampling outside.
    const t = layerTransform(this.lastCameraClamp.effective, PARALLAX.display, W, H);
    const pane = transformBounds({ minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h },
      t, W / 2, this.geom.horizon);
    const cx = (pane.minX + pane.maxX) / 2, cy = (pane.minY + pane.maxY) / 2;
    if (cx < 0 || cx > W || cy < 0 || cy > H) return;
    const x = cx * (1 - 1 / zoom);
    const y = cy * (1 - 1 / zoom);
    const ctx = this.canvas.getContext("2d");
    ctx.drawImage(this.canvas, x, y, w, h, 0, 0, W, H);
    // At close range resolve the selected room's sash over the soft
    // magnified lights. Fade the detail away before the skyline is visible.
    if (zoom <= 4) return;
    ctx.save();
    const pw = r.w * t.s * zoom, ph = r.h * t.s * zoom;
    const theme = this.theme;
    const gold = theme.id === "midnight-gold";
    const tint = gold ? "6,10,24" : hexToRgb(theme.sky.top).join(",");
    ctx.globalAlpha = Math.min(1, (zoom - 4) / 12);
    const shade = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * .48);
    shade.addColorStop(0, `rgba(${tint},0)`);
    shade.addColorStop(.42, `rgba(${tint},.72)`);
    shade.addColorStop(1, `rgba(${tint},.92)`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    ctx.translate(cx - pw / 2, cy - ph / 2);
    const glass = ctx.createLinearGradient(0, 0, 0, ph);
    glass.addColorStop(0, gold ? "#ffedbc" : theme.textColor);
    glass.addColorStop(1, gold ? "#d88b45" : theme.glowColor);
    ctx.globalAlpha *= glow;
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, pw, ph);
    ctx.fillStyle = gold ? "#382d29" : theme.foreground.shore;
    ctx.fillRect(.48 * pw, 0, .04 * pw, ph);
    ctx.fillRect(0, .23 * ph, pw, .025 * ph);
    ctx.restore();
  }

  renderFrame(city: City, frame: FrameResult, opts: RenderFrameOpts = {}): void {
    const timeMs = opts.reducedMotion ? 0 : (opts.timeMs ?? 0);
    const quality = opts.quality ?? 0;
    const theme = city.blueprint?.theme ?? getTheme(opts.theme ?? this.themeId);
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
    const gpu = this.gpuScene(theme.id);
    let effective = requested;
    // Show-wide envelope avoids re-centering as letters enter and leave.
    // Live bounds remain a safety fallback for transient effects and pixel minima.
    const active = this.textBounds(frame);
    const envelope = opts.cameraEnvelope;
    const planned = envelope ? {
      minX: geom.offsetX + envelope.minX * geom.scaleX, maxX: geom.offsetX + envelope.maxX * geom.scaleX + 1,
      minY: horizon - envelope.maxY * geom.scaleY, maxY: horizon - envelope.minY * geom.scaleY + 1,
    } : null;
    const bounds = planned && active ? {
      minX: Math.min(planned.minX, active.minX), minY: Math.min(planned.minY, active.minY),
      maxX: Math.max(planned.maxX, active.maxX), maxY: Math.max(planned.maxY, active.maxY),
    } : planned ?? active;
    this.lastCameraClamp = { clamped: false, requested, effective };
    if (bounds) {
      const dispT = layerTransform(requested, PARALLAX.display, W, H);
      let bottom = H;
      if (opts.guardShore) {
        // The closest layer moves independently. Reserve its highest silhouette
        // at both requested and neutral poses, including the winter train.
        const plan = this.foregroundFor(city, geom, theme, gpu ? "webgl2" : "canvas2d").plan;
        const top = Math.min(plan.top, plan.shoreTop - H * .06);
        const shore = geom.compact ? compactShoreTransform(requested, W)
          : layerTransform(requested, PARALLAX.foreground, W, H);
        const anchor = geom.compact ? H : horizon;
        bottom = Math.min(top, anchor + (top - anchor) * shore.s + shore.ty);
      }
      const fit = fitLayerTransformToBounds(bounds, dispT, W / 2, horizon, W, bottom, opts.guardShore ? 2 : 0);
      if (fit.clamped) {
        this.stats.cameraClamps++;
        effective = cameraFromLayerTransform(fit.transform, PARALLAX.display, W, H);
      }
      this.lastCameraClamp = { clamped: fit.clamped, requested, effective };
    }

    // --- weather field (deterministic; rebuilt only on key change) ---
    const effWeather = opts.weather === null ? { kind: "clear" as WeatherKind, intensity: 0 } : (opts.weather ?? theme.weather);
    const wKey = `${cityGeometrySeed(city)}|${effWeather.kind}|${effWeather.intensity}|${quality}`;
    if (this.weatherKey !== wKey) {
      this.weatherField = buildWeatherField(cityGeometrySeed(city), effWeather.kind, effWeather.intensity, quality);
      this.weatherKey = wKey;
    }
    const field = this.weatherField!;

    // U19c: the light-first GPU renderer draws the whole frame when it can.
    if (gpu && this.drawWithGl(gpu, ctx, city, frame, geom, theme, quality, effective, field, bloom, timeMs, opts.clearTopRows)) {
      this.backend = "webgl2";
      this.stats.framesDrawn++;
      return;
    }
    this.backend = "canvas2d";
    if (this.painting?.draw(ctx, W, H, horizon, layerTransform(effective, PARALLAX.display, W, H), { frame, timeMs, quality, field, at: opts.at })) {
      this.stats.framesDrawn++;
      return;
    }
    // A GPU frame that failed hands the show to Canvas 2D: build its layers
    // (by key: a cache left from an earlier theme may still be set).
    if (gpu) this.setScene(city, theme.id);

    const screenHorizon = horizon + layerTransform(effective, PARALLAX.display, W, H).ty;
    // U18a: a busy city lights its own sky — a warm dome behind the skyline.
    // U19a: and it never goes fully dark. The far city keeps a share of its
    // rooms and its sky glow through the letter (ART_DIRECTION.nightLife).
    const life = ART_DIRECTION[theme.id].nightLife;
    const bustleLevel = frame.bustle && frame.bustle > 0.005 ? frame.bustle : 0;
    const skyGlow = Math.max(bustleLevel, life.skyGlow);
    const glowing = skyGlow > 0.005 && quality < 2;
    // ...and the far city twinkles with thousands of rooms (static-cache space).
    const distant = Math.max(bustleLevel, life.distant);
    const bareShore = city.blueprint && theme.silhouette;
    const twinkling = !bareShore && distant > 0.005;
    // Starry Night: stars breathe in the sky, behind the city.
    const stars = theme.id === STARRY_THEME && quality < 2 ? this.starrySky : null;
    const paintBackdrop = (c: any) => {
      // layers 1+2 (static: sky, celestial, far skyline, haze, water base)
      // Clouds are already baked behind the distant skyline; no per-frame cloud blits.
      if (this.staticCache) c.drawImage(this.staticCache, 0, 0);
      if (stars) drawStarPulse(c, stars, timeMs);
      if (glowing) this.drawCitySkyGlow(c, theme, W, H, screenHorizon, skyGlow);
      if (twinkling) this.drawDistantLights(c, city, theme, W, H, horizon, distant);
    };
    // Between the prologue's fades and the camera's moves these layers do not
    // change for seconds on end; then one opaque copy stands in for them.
    const backdrop = stars || !this.staticCache || !(glowing || twinkling) ? null : this.backdropFor(
      `${this.staticKey}|${theme.id}|${glowing ? `${skyGlow}@${Math.floor(screenHorizon)}` : ""}|${twinkling ? `${distant}@${city.seed}|${horizon.toFixed(1)}` : ""}`,
      W, H, paintBackdrop);
    if (backdrop) ctx.drawImage(backdrop, 0, 0);
    else paintBackdrop(ctx);
    if (glowing) this.drawCitySkyGlowFoot(ctx, theme, W, screenHorizon, skyGlow);
    // fog back pass (§8.4): bands veil the skyline, buildings stay in front
    const particles = weatherParticlesAt(field, timeMs, W, H, WEATHER_STYLES[theme.id], effective);
    if (field.kind === "fog") this.drawFog(ctx, field, W, H, 1, timeMs, screenHorizon);
    if (particles.length) this.drawWeather(ctx, city, field, geom, W, H, timeMs, effective, "far", particles);
    // layers 3+4: structure + windows, with display parallax
    ctx.save();
    this.applyLayer(ctx, effective, PARALLAX.display, W, horizon);
    // U7 firework: sparks sit in the sky BEHIND the city (shells rise from
    // the streets between the towers); the burst flash lights the facades.
    if (frame.firework && !frame.firework.foreground) this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, false);
    if (this.structureCache) {
      // Under a resting camera the 2× layer lands on exact 2×2 blocks, whose
      // average is the 1× copy the water already uses: copy that instead.
      const lens = layerTransform(effective, PARALLAX.display, W, H);
      const resting = lens.s === 1 && Number.isInteger(lens.tx) && Number.isInteger(lens.ty)
        && this.structureCache.width === W * 2 && this.structureCache.height === H * 2;
      this.blitStructure(ctx, (resting && this.structureReflect) || this.structureCache, W, H);
    }
    if (city.blueprint?.theme.id === "harbor-lights") {
      // Skip the beam, rather than throw, if the lighthouse has no projected rectangle.
      const lens = harborBeamAnchor(city.buildings, geom);
      if (lens) paintHarborBeam(ctx, lens.x, lens.y, W, H, timeMs);
    }
    // U8: warm light spilled on the walls around lit text, under the windows.
    if (quality < 2 && bloom > 0) this.drawWallSpill(ctx, frame, geom, theme, bloom);
    if (frame.bustle && frame.bustle > 0.005 && quality < 2) this.drawBustleGlow(ctx, city, frame, geom, theme);
    ctx.restore();
    // light bloom: the halo goes UNDER the opaque window bodies
    // (same display transform is re-applied right after).
    // Half-alpha mist sits behind the lit windows, not over the text.
    if (field.kind === "fog") this.drawFog(ctx, field, W, H, 0.5, timeMs, screenHorizon);
    const seedPhase = (cityGeometrySeed(city) % 7) * 0.9;
    const lightBloom = quality < 2 && bloom > 0
      ? this.buildLightBloom(frame, geom, theme, quality, bloom, effective, timeMs, seedPhase)
      : null;
    if (lightBloom) this.compositeLightBloom(ctx, lightBloom, "sky", effective, horizon);
    ctx.save();
    this.applyLayer(ctx, effective, PARALLAX.display, W, horizon);
    this.drawLitWindows(ctx, frame, geom, quality, bloom);
    // U19a: the far shore's lamps and traffic at the towers' feet.
    const street = bareShore ? null : this.nightLifeFor(city, geom, theme, W, H);
    if (street) drawStreetLife(ctx, street, this.lampStrip, timeMs, quality, 0.88 + 0.12 * bustleLevel);
    // Noir omits the legacy mast geometry and its corresponding beacon.
    // Neither Minimal Noir nor the two oil paintings carry modern masts.
    if (theme.id !== "minimal-noir" && theme.id !== PAINTED_THEME && theme.id !== STARRY_THEME) this.drawAviationLights(ctx, city, geom, timeMs, theme);
    // A tall skyline can leave no usable sky; its bounded fallback stays visible.
    if (frame.firework?.foreground) this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, false);
    if (frame.firework) this.drawFireworkFlash(ctx, frame.firework, geom, false);
    ctx.restore();
    // U14d water reflection: shared depth waves, actual cached structure,
    // and live lit map. Water and display retain the same camera transform.
    if (quality < 2) this.drawReflection(ctx, city, frame, geom, theme, quality, bloom, effective, timeMs, field);
    // U19a: every far-shore lamp throws its own broken streak on the water.
    if (quality < 2 && street && street.lamps.length && theme.water.reflectionAlpha > 0) {
      const motion = waterMotion(theme, (cityGeometrySeed(city) % 7) * 0.9, H, horizon, timeMs, weatherWaveForce(this.weatherField));
      ctx.save();
      this.applyLayer(ctx, effective, PARALLAX.water, W, horizon);
      drawStreetStreaks(ctx, street, motion, theme.water.squash, timeMs, H, Math.min(1.25, theme.water.reflectionAlpha / 0.5) * (1 + 0.2 * bustleLevel),
        layerView(effective, PARALLAX.water, W, H, horizon));
      ctx.restore();
    }
    if (city.blueprint?.composition.moon) {
      const motion = waterMotion(theme, (cityGeometrySeed(city) % 7) * 0.9, H, screenHorizon, timeMs, weatherWaveForce(this.weatherField));
      paintMoonPath(ctx, motion, W * theme.moon.x, Math.max(2, H * 0.03) * theme.moon.radius, timeMs);
    }
    // Light pillars and sparkle ride over the reflection, but behind land.
    if (lightBloom) this.compositeLightBloom(ctx, lightBloom, "water", effective, horizon);
    if (lightBloom && quality === 0) this.drawWaterGlints(ctx, lightBloom, geom, theme, effective);
    // layer 5: foreground — near shore band + rooftops standing on it (§4.2)
    this.drawForeground(ctx, city, geom, theme, effective, timeMs);
    // Only middle/near precipitation rides over the scene.
    if (particles.length) this.drawWeather(ctx, city, field, geom, W, H, timeMs, effective, "front", particles);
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
        // U18a: the bustling city glows about twice as warm.
        if (frame.bustle && frame.bustle > 0.005) {
          ctx.globalAlpha = Math.min(1, frame.bustle);
          ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
          ctx.globalAlpha = 1;
        }
      }
      // Leave negative space quiet; explicit weather remains supported.
      if (theme.id === PAINTED_THEME) {
        // Text bounds are facade space; the leaves are drawn in screen space.
        const tb = this.textBounds(frame);
        const lt = layerTransform(effective, PARALLAX.display, W, H);
        const sx = (x: number) => W / 2 + lt.tx + (x - W / 2) * lt.s;
        const sy = (y: number) => horizon + lt.ty + (y - horizon) * lt.s;
        drawFallingLeaves(ctx, city.seed, W, H, timeMs,
          tb ? { minX: sx(tb.minX), maxX: sx(tb.maxX), minY: sy(tb.minY), maxY: sy(tb.maxY) } : null);
      } else if (theme.id !== "minimal-noir" && theme.id !== STARRY_THEME) {
        ctx.fillStyle = "rgba(200,220,255,0.16)";
        for (let i = 0; i < 22; i++) {
          const px = ((i * 173 + Math.floor(timeMs / 60) * (1 + (i % 3))) % (W + 40)) - 20;
          const py = (i * 89) % Math.floor(horizon * 0.85) + Math.sin(timeMs / 1400 + i) * 3;
          ctx.fillRect(px, py, 1.6, 1.6);
        }
      }
    }
    if (quality < 2 && theme.post.vignette > 0) {
      ctx.drawImage(this.vignetteFor(W, H, theme), 0, 0);
    }
    if (quality === 0 && theme.post.grain > 0) {
      ctx.save();
      ctx.globalAlpha = theme.post.grain * 0.6;
      const off = (Math.floor(timeMs / 120) % 3) - 1;
      ctx.drawImage(this.grainFrameFor(W, H), off, off);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    this.stats.framesDrawn++;
  }

  /** U19a: the far-shore night-life plan, rebuilt only with the scene. */
  private nightLifeCache: NightLifePlan | null = null;
  private lampStrip: LampStrip | null = null;
  nightLifeFor(city: City, geom: SceneGeom, theme: Theme, W: number, H: number): NightLifePlan {
    let keep: { min: number; max: number } | null = null;
    for (const b of city.buildings) {
      if (!b.isDisplay) continue;
      const r = geom.buildingRects.get(b.id);
      if (!r) continue;
      keep = keep ? { min: Math.min(keep.min, r.x), max: Math.max(keep.max, r.x + r.w) } : { min: r.x, max: r.x + r.w };
    }
    const geometrySeed = cityGeometrySeed(city);
    const key = nightLifeKey(geometrySeed, W, H, geom.horizon, theme, keep);
    if (!this.nightLifeCache || this.nightLifeCache.key !== key) {
      this.nightLifeCache = planNightLife(geometrySeed, W, H, geom.horizon, theme, keep);
      const sprites = new Map<string, CanvasLike>();
      this.lampStrip = paintLampStrip(this.nightLifeCache, (rgb) => {
        let sprite = sprites.get(rgb);
        if (!sprite) { sprite = makeGlowSprite(48, rgbHex(rgb)); sprites.set(rgb, sprite); }
        return sprite;
      });
    }
    return this.nightLifeCache;
  }

  /** U18a: each busy tower glows as a whole — one soft sprite per building,
   *  weighted by how much of its facade is lit, added under the windows. */
  private drawBustleGlow(ctx: any, city: City, frame: FrameResult, geom: SceneGeom, theme: Theme): void {
    const sums = new Map<string, number>();
    // Working floors: lit window count and vertical extent per building row.
    const floors = new Map<string, { n: number; y: number; h: number; sum: number; color: string }>();
    for (const [key, fw] of frame.lit) {
      if (fw.isText) continue;
      const c1 = key.indexOf(":");
      const id = key.slice(0, c1);
      sums.set(id, (sums.get(id) ?? 0) + fw.brightness);
      if (fw.brightness < 0.35) continue;
      const g = geom.winGeom.get(key);
      if (!g) continue;
      const fk = key.slice(0, key.indexOf(":", c1 + 1));
      const f = floors.get(fk);
      if (f) { f.n++; f.sum += fw.brightness; }
      else floors.set(fk, { n: 1, y: g.y, h: g.h, sum: fw.brightness, color: fw.color });
    }
    const prev = ctx.globalCompositeOperation ?? "source-over";
    ctx.globalCompositeOperation = "lighter";
    const sprite = this.glowFor(windowLightColor(theme.glowColor));
    const strength = theme.id === "minimal-noir" ? 0.1 : 0.2;
    const level = Math.min(1, frame.bustle!);
    for (const b of city.buildings) {
      const rect = geom.buildingRects.get(b.id);
      const sum = sums.get(b.id);
      if (!rect || !sum || !b.windows.length) continue;
      const a = strength * level * Math.min(1, (sum / b.windows.length) * 2.2);
      if (a <= 0.004) continue;
      const rw = rect.w * 2.1;
      const rh = rect.h * 1.25;
      ctx.globalAlpha = a;
      ctx.drawImage(sprite, rect.x + rect.w / 2 - rw / 2, rect.top + rect.h * 0.45 - rh / 2, rw, rh);
    }
    // A floor lit end to end spills a soft horizontal band of light.
    const byId = new Map(city.buildings.map((b) => [b.id, b]));
    for (const [fk, f] of floors) {
      const b = byId.get(fk.slice(0, fk.indexOf(":")));
      const rect = b && geom.buildingRects.get(b.id);
      if (!b || !rect || f.n < Math.max(4, b.windowCols * 0.8)) continue;
      ctx.globalAlpha = 0.16 * level * Math.min(1, f.sum / f.n);
      const bh = f.h * 3.2;
      ctx.drawImage(this.glowFor(windowLightColor(f.color)), rect.x - rect.w * 0.08, f.y + f.h / 2 - bh / 2, rect.w * 1.16, bh);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = prev;
  }

  /** U18a: the far city's carpet of lights, baked once per scene. */
  private distantLightsCache: { key: string; canvas: CanvasLike; y0: number } | null = null;
  private drawDistantLights(ctx: any, city: City, theme: Theme, W: number, H: number, horizon: number, level: number): void {
    const key = `${city.seed}|${city.blueprint?.key ?? theme.id}|${W}|${H}|${horizon.toFixed(1)}`;
    if (!this.distantLightsCache || this.distantLightsCache.key !== key) {
      // U19a: the lights are drawn every frame now, not only in the
      // prologue, so the cache holds just their band: distant towers rise at
      // most 0.44 × horizon (paintDistantLights). An integer offset keeps the
      // pixels identical to a full-frame cache at a third of the blit.
      const y0 = Math.max(0, Math.floor(horizon * 0.56) - 2);
      const y1 = Math.min(H, Math.ceil(horizon) + 2);
      const canvas = createCanvas(W, Math.max(1, y1 - y0));
      const c: any = canvas.getContext("2d");
      if (!c) return;
      c.translate(0, -y0);
      const art = ART_DIRECTION[theme.id];
      paintDistantLights(c, planDistantSkyline(cityGeometrySeed(city), W / H, art), W, H, horizon, theme, art, city.seed);
      this.distantLightsCache = { key, canvas, y0 };
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, level);
    ctx.drawImage(this.distantLightsCache.canvas, 0, this.distantLightsCache.y0);
    ctx.restore();
  }

  /** Sky, glow and far lights as one opaque bitmap. Built only when two
   *  frames in a row ask for the same picture, so a saved image or a moving
   *  light pays nothing for it; the pixels are the same either way. */
  private backdrop: { asked: string; key: string; canvas: CanvasLike | null } | null = null;
  private backdropFor(key: string, W: number, H: number, paint: (c: any) => void): CanvasLike | null {
    const b = this.backdrop ??= { asked: "", key: "", canvas: null };
    if (b.canvas && b.key === key) return b.canvas;
    const again = b.asked === key;
    b.asked = key;
    if (!again) return null;
    b.canvas ??= createCanvas(W, H);
    const c: any = b.canvas.getContext("2d");
    paint(c); // starts with the opaque static layer: nothing shows through
    b.key = key;
    return b.canvas;
  }

  /** U18a city sky glow: a soft vertical gradient in the theme glow colour,
   *  densest at the skyline. U19a keeps it lit all night, so it is baked once
   *  as a strip that follows the camera in whole pixels. */
  private citySkyGlowCache: { key: string; canvas: CanvasLike } | null = null;
  private drawCitySkyGlow(ctx: any, theme: Theme, W: number, H: number, horizon: number, level: number): void {
    const foot = Math.floor(horizon);
    const top = Math.max(0, foot - Math.round(H * 0.5));
    const h = foot - top;
    if (h <= 0) return;
    const key = `${theme.id}|${theme.glowColor}|${W}|${h}`;
    if (!this.citySkyGlowCache || this.citySkyGlowCache.key !== key) {
      const [r, g, b] = hexToRgb(theme.glowColor);
      const a = citySkyGlowAlpha(theme);
      const canvas = createCanvas(W, h);
      const c: any = canvas.getContext("2d");
      const grad = c.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, `rgba(${r},${g},${b},${a})`);
      grad.addColorStop(0.35, `rgba(${r},${g},${b},${(a * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      c.fillStyle = grad;
      c.fillRect(0, 0, W, h);
      this.citySkyGlowCache = { key, canvas };
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, level);
    ctx.drawImage(this.citySkyGlowCache.canvas, 0, top);
    ctx.restore();
  }

  /** The glow's last, partly covered row: with it the edge still glides
   *  between pixels while the camera rises. */
  private drawCitySkyGlowFoot(ctx: any, theme: Theme, W: number, horizon: number, level: number): void {
    const foot = Math.floor(horizon);
    if (horizon <= foot) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, level);
    ctx.fillStyle = `rgba(${hexToRgb(theme.glowColor).join(",")},${citySkyGlowAlpha(theme)})`;
    ctx.fillRect(0, foot, W, horizon - foot);
    ctx.restore();
  }

  /** U8 wall spill: one soft glow sprite per tower, sized to the lit text
   *  on that tower and weighted by its brightness, added onto the wall
   *  (clipped to the tower) before the windows are drawn over it. */
  private drawWallSpill(ctx: any, frame: FrameResult, geom: SceneGeom, theme: Theme, bloom: number): void {
    const level = ART_DIRECTION[theme.id].wallSpill * spillExposure(theme);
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
      const rw = Math.max(b.maxX - b.minX, rect.w * 0.5) * 1.65;
      const rh = Math.max(b.maxY - b.minY, rect.w * 0.5) * 1.65;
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

  /** Draw a structure bitmap (1× or supersampled) into the W×H stage space.
   *  Only the rows that hold architecture: the open sky and the water are
   *  about half of the bitmap and used to cost as much as the city. */
  private blitStructure(ctx: any, cache: CanvasLike, W: number, H: number): void {
    const k = cache.height / H;
    const band = this.structureBand;
    const y0 = band ? Math.max(0, Math.floor(band.top * k)) : 0;
    const y1 = band ? Math.min(cache.height, Math.ceil(band.bottom * k)) : cache.height;
    const blit = () => {
      if (y1 - y0 >= cache.height || y1 <= y0) ctx.drawImage(cache, 0, 0);
      else ctx.drawImage(cache, 0, y0, cache.width, y1 - y0, 0, y0, cache.width, y1 - y0);
    };
    if (cache.width === W && cache.height === H) { blit(); return; }
    // Bilinear from a 2× source is a near box filter at ~0.5 scale:
    // sharper (and cheaper) than the mipmapped "high" path.
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    ctx.scale(W / cache.width, H / cache.height);
    blit();
    ctx.restore();
  }

  private drawLitWindows(
    ctx: any,
    frame: FrameResult,
    geom: SceneGeom,
    quality: 0 | 1 | 2,
    bloom: number,
  ): void {
    // Compute the projected pitch once per pass, not once per window.
    const haloLimits = localHaloLimits(geom.scaleX, geom.scaleY, geom.windowScale ?? 1);
    // fillStyle parsing is the hot-loop cost: only set it when it changes.
    let style = "";
    let rawTextColor: string | undefined;
    let textColor = "";
    const fill = (c: string) => { if (c !== style) { ctx.fillStyle = c; style = c; } };
    // Ambient panes do not overlap (in a thumbnail neighbours may share an
    // edge pixel), so paint them by colour: a city has only a handful. The
    // order counts within a pane: ceiling light over body, curtain over both.
    type Pane = [alpha: number, x: number, y: number, w: number, h: number];
    const layers = [0, 1, 2].map(() => new Map<string, Pane[]>());
    const add = (layer: number, color: string, ...pane: Pane) => {
      const to = layers[layer]!, list = to.get(color);
      if (list) list.push(pane); else to.set(color, [pane]);
    };
    const paintAmbient = () => {
      for (const layer of layers) {
        for (const [color, panes] of layer) {
          fill(color);
          for (const [alpha, x, y, w, h] of panes) { ctx.globalAlpha = alpha; ctx.fillRect(x, y, w, h); }
        }
        layer.clear();
      }
    };
    for (const [key, fw] of frame.lit) {
      const g = geom.winGeom.get(key);
      if (!g) continue;
      if (fw.isText) {
        // A letter's halo does reach its neighbours: keep it in order.
        paintAmbient();
        if (fw.color !== rawTextColor) {
          rawTextColor = fw.color;
          textColor = windowLightColor(fw.color);
        }
        const color = textColor;
        const brightness = Math.min(1, fw.brightness);
        // §8.1: glow sprite (local halo) + colored body (soft edge) +
        // white-hot core. Brightness is capped by construction (<=1), so
        // text reads clearly without blowing out.
        if (quality < 2 && bloom > 0) {
          // U8 base reach; U16b gently compresses only excess local reach
          // toward each physical cell pitch. Wall spill, diffuse bloom and
          // reflection retain their independent, calibrated light fields.
          const gs = g.w * (quality === 0 ? 3.7 : 2.7) * (0.55 + 0.65 * bloom);
          const k = gs > haloLimits.x || gs > haloLimits.y ? localHaloCompression(brightness) : 0;
          const gx = gs - k * Math.max(0, gs - haloLimits.x);
          const gy = gs - k * Math.max(0, gs - haloLimits.y);
          ctx.globalAlpha = brightness * TEXT_GLOW_ALPHA;
          ctx.drawImage(this.paneHaloFor(color), g.x + g.w / 2 - gx / 2, g.y + g.h / 2 - gy / 2, gx, gy);
        }
        ctx.globalAlpha = brightness;
        fill(color);
        ctx.fillRect(g.x, g.y, g.w, g.h);
        ctx.globalAlpha = brightness * 0.38;
        fill("#f5f5f5");
        const iw = g.w * 0.44;
        const ih = g.h * 0.44;
        ctx.fillRect(g.x + (g.w - iw) / 2, g.y + (g.h - ih) / 2, iw, ih);
      } else {
        // Bustle lights may exceed brightness 1 (cool office floors reach
        // ~1.38); Canvas ignores alpha > 1 and would keep the previous pane's.
        const alpha = ambientPaneAlpha(fw.brightness, g.fade, g.room);
        add(0, fw.color, alpha, g.x, g.y, g.w, g.h);
        // U19a: a lit room is not flat paint. Its ceiling light makes the
        // head of the pane brighter, and some rooms show a drawn curtain or
        // a blind half down. Only where a pane is big enough to show it.
        if (quality === 0 && g.room && g.h >= 4 && g.w >= 3) {
          const r = hash01(Math.round(g.x * 7.3) ^ Math.imul(Math.round(g.y * 3.1) + 1, 0x9e3779b1));
          add(1, ceilingColor(fw.color), alpha * 0.5, g.x, g.y, g.w, Math.max(1, Math.round(g.h * 0.36)));
          if (r < 0.22) {
            const cw = Math.max(1, Math.round(g.w * (0.3 + r)));
            add(2, "#000000", Math.min(1, alpha * 0.55), r < 0.11 ? g.x : g.x + g.w - cw, g.y, cw, g.h);
          } else if (r > 0.86) {
            add(2, "#000000", Math.min(1, alpha * 0.5), g.x, g.y, g.w, Math.max(1, Math.round(g.h * (r - 0.62) * 1.6)));
          }
        }
      }
    }
    paintAmbient();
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
    const waterGlints: LightBloom["waterGlints"] = [];
    if (textSum > 0 && strength > 0) {
      a.save();
      this.applyLayer(a, cam, PARALLAX.water, W, horizon);
      style = "";
      this.forEachPillarDash(frame, geom, theme, timeMs, seedPhase, (_g, fw, x, y, w, h, depth, glint, crest) => {
        a.globalAlpha = Math.min(1, Math.min(1, fw.brightness) * strength * (1 - depth * 0.85) * Math.min(1, (1 - depth) * 5) * glint);
        if (fw.color !== style) { style = fw.color; a.fillStyle = windowLightColor(style); }
        a.fillRect(x, y, w, h);
        // Retain only bright crests, not the whole dash field. Replay them
        // after the reflection, in the original order, without a second
        // column aggregation, waterMotion table or trigonometric walk.
        if (quality === 0 && crest >= 0.82) {
          const gw = w * 0.6 * (crest - 0.6) * 2.5;
          const alpha = Math.min(1, Math.min(1, fw.brightness) * Math.min(1.2, strength) * 0.6 * (1 - depth));
          waterGlints.push([x + w / 2 - gw / 2, y + h * 0.3, gw, Math.max(0.6, h * 0.4), alpha]);
        }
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
    return { image: acc, waterGlints, textSum, fill, region };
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
    const motion = waterMotion(theme, seedPhase, H, horizon, timeMs, weatherWaveForce(this.weatherField));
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
      let d = 0;
      // Seeded irregular fragments, growing in scale toward the viewer.
      for (let i = 0; i < 512 && d < reach; i++) {
        const depth = d / reach;
        const y = y0 + d;
        const v = waterDepth(motion, y);
        const fragment = hash01(Math.round(g.x / H * 8192) ^ Math.imul(i + 1, 104729) ^ Math.round(seedPhase * 4096));
        const step = dash * (1.15 + .48 * fragment + .48 * v);
        const sway = waterShift(motion, y) + Math.sin(timeMs / 760 + y / H * 59 + seedPhase) * g.w * (.2 + .45 * depth);
        const crest = Math.sin(timeMs / 430 - y / H * 103 + g.x / H * 27 + seedPhase);
        const glint = (.67 + .33 * Math.max(0, crest)) * (.72 + .28 * fragment);
        const w = g.w * (1.1 + v * 1.05) * (.8 + .4 * fragment);
        const h = Math.min(reach - d, step * (.53 + .31 * fragment));
        if (h > 0) draw(g, fw, g.x + g.w / 2 - w / 2 + sway, y, w, h, depth, glint, crest);
        d += step;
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
  ): void {
    const strength = theme.water.reflectionAlpha / 0.5;
    if (lb.textSum <= 0 || strength <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    this.applyLayer(ctx, cam, PARALLAX.water, this.canvas.width, geom.horizon);
    ctx.fillStyle = SHIMMER_COLOR;
    for (const [x, y, w, h, alpha] of lb.waterGlints) {
      ctx.globalAlpha = alpha;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** World (y up) → screen; mirrored about the horizon for reflections. */
  private fwPoint(geom: SceneGeom, x: number, y: number, mirror: boolean, squash: number): [number, number] {
    const sy = geom.horizon - y * geom.scaleY;
    return [geom.offsetX + x * geom.scaleX, mirror ? geom.horizon + (geom.horizon - sy) * squash : sy];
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
    motion?: WaterMotion,
    bottom?: number,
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
        x += motion ? waterShift(motion, y) : Math.sin(timeMs / 620 + x * 0.045) * 1.2;
      }
      const a = Math.min(1, sp.a) * k;
      const gs = sprite ? pitch * glowScale * sp.r * (0.55 + 0.65 * bloom) : 0;
      // Most of a high burst mirrors below the stage: nothing to draw there.
      if (y - gs - pitch * sp.r - 1 > bottom!) return;
      if (sprite) {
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
    motion?: WaterMotion,
  ): void {
    if (!fw.flashes.length) return;
    const sprite = this.glowFor(fw.color);
    const prev = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = "lighter";
    for (const f of fw.flashes) {
      let [x, y] = this.fwPoint(geom, f.x, f.y, mirror, squash);
      if (mirror && motion) x += waterShift(motion, y);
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
    const seedPhase = (cityGeometrySeed(city) % 7) * 0.9;
    const motion = waterMotion(theme, seedPhase, H, horizon, timeMs, weatherWaveForce(this.weatherField));
    const canClip = typeof ctx.clip === "function" && typeof ctx.rect === "function";
    const bands = canClip ? reflectionBands(motion, squash, quality) : [];
    ctx.save();
    this.applyLayer(ctx, cam, PARALLAX.water, W, horizon);
    // U7: the firework reflects first, so mirrored towers stand in front.
    if (frame.firework) {
      ctx.save();
      ctx.globalAlpha = 1;
      this.drawFireworkSparks(ctx, frame.firework, geom, quality, bloom, true, squash, strength, timeMs, motion, layerView(cam, PARALLAX.water, W, H, horizon)[2]);
      this.drawFireworkFlash(ctx, frame.firework, geom, true, squash, strength, motion);
      ctx.restore();
    }
    // U14d: the actual cached architecture is reflected in nonuniform
    // horizontal depth bands. A weak base bridges subpixel clip seams.
    // 7 blits at full quality, 5 at medium; no new full-size buffer.
    if (this.structureCache) {
      const passes = [{ start: 0, end: 0, dx: 0, alpha: canClip ? .12 : .35 }, ...bands];
      for (const { start, end, dx, alpha } of passes) {
        ctx.save();
        if (end > start) {
          ctx.beginPath();
          ctx.rect(-W, horizon + start, W * 3, end - start);
          ctx.clip();
        }
        ctx.globalAlpha = alpha * strength;
        ctx.translate(dx, horizon * (1 + squash));
        ctx.scale(1, -squash);
        this.blitStructure(ctx, this.structureReflect ?? this.structureCache, W, H);
        ctx.restore();
      }
    }
    // Mirrored lit windows still use THIS frame's actual lit map and
    // camera. Each pane, halo and glint uses the structure strip transport;
    // crossing primitives are cut at the same band edges: a plain pane by
    // arithmetic, a lit letter's halo, body and glint by a clip. Pillars
    // and fireworks still follow the continuous water field.
    // At near-water depths the reflected pane flattens and widens, while
    // the calibrated body/glow alpha and ambient air fade stay unchanged.
    // The halo is often wider than its pane/glint. Preserve the original
    // per-window strip clips and paint order, but do not issue rectangle
    // fills whose entire footprint lies beyond an active clip. Keep a
    // two-device-pixel fringe, converted to the untransformed layer space.
    const scale = layerTransform(cam, PARALLAX.water, W, H).s;
    const clipPad = Number.isFinite(scale) && scale > 0 ? 2 / scale : Infinity;
    let rawTextColor: string | undefined;
    let textColor = "";
    for (const [key, fw] of frame.lit) {
      const g = geom.winGeom.get(key);
      if (!g) continue;
      const y = horizon + (horizon - (g.y + g.h)) * squash;
      const d = waterDepth(motion, y);
      const rw = g.w * (1 + .95 * d), rh = Math.max(.65, g.h * squash * (1 - .60 * d));
      const baseX = g.x + (g.w - rw) / 2;
      const gs = fw.isText && quality < 2 && bloom > 0
        ? g.w * (quality === 0 ? 3.3 : 2.4) * (0.55 + 0.65 * bloom) : 0;
      const extent = Math.max(rh, gs);
      if (!fw.isText) {
        // Same air (and tone) as the facade: keeps the ambient
        // reflection-to-facade ratio at 0.6 × strength.
        ctx.globalAlpha = Math.min(1, ambientPaneAlpha(fw.brightness, g.fade, g.room) * 0.6 * strength);
        ctx.fillStyle = fw.color;
        paintPaneSlices(bands, horizon, y, rh, (dx, top, h) => ctx.fillRect(baseX + dx, top, rw, h));
        continue;
      }
      // Text colour, brightness and shimmer are invariant across slices.
      if (fw.color !== rawTextColor) {
        rawTextColor = fw.color;
        textColor = windowLightColor(fw.color);
      }
      const color = textColor;
      const brightness = Math.min(1, fw.brightness);
      const s = quality === 0 ? reflectionShimmer(g.x / H * 540, g.y / H * 540, timeMs, seedPhase) : 0;
      const gw = rw * (1.2 + 0.9 * s);
      const gh = Math.max(0.6, rh * 0.32);
      const gy = y + (rh - gh) / 2;
      paintReflectionSlices(ctx, bands, horizon, W, y + (rh - extent) / 2, extent,
        (dx, lo = -Infinity, hi = Infinity) => {
          const x = baseX + dx;
          if (gs > 0) {
            ctx.globalAlpha = brightness * REFLECTION_GLOW_ALPHA * strength;
            ctx.drawImage(this.glowFor(color), x + rw / 2 - gs / 2, y + rh / 2 - gs / 2, gs, gs);
          }
          if (!(y + rh + clipPad < lo || y - clipPad > hi)) {
            ctx.globalAlpha = brightness * 0.6 * strength;
            ctx.fillStyle = color;
            ctx.fillRect(x, y, rw, rh);
          }
          // U8: light shimmer — a short horizontal glint sliding across the
          // mirrored letter, like the water catching it.
          if (s > 0.02 && !(gy + gh + clipPad < lo || gy - clipPad > hi)) {
            ctx.globalAlpha = brightness * 0.5 * s * strength;
            ctx.fillStyle = SHIMMER_COLOR;
            ctx.fillRect(x + rw / 2 - gw / 2, gy, gw, gh);
          }
        });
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
      for (const d of [0,.18,.40,.65,1]) fade.addColorStop(d, `rgba(${br},${bg},${bb},${waterVeil(theme, d)})`);
      this.reflectionFadeCache = { key: fadeKey, grad: fade };
    }
    ctx.fillStyle = this.reflectionFadeCache.grad;
    ctx.fillRect(0, horizon, W, H - horizon);
    // Water surface: broken, low-contrast glints instead of evenly
    // spaced full-width scanlines. Keep all mirrored window positions and
    // calibrated reflection alpha ratios above unchanged.
    const art = ART_DIRECTION[theme.id];
    const raining = field.kind === "light-rain" || field.kind === "heavy-rain";
    paintWaterSurface(ctx, motion, W, hashSeed(cityGeometrySeed(city)), timeMs, raining, art.waterRgb, art.waterDetail);
  }

  /** U12 near shore, baked once per (city, size, theme): a stone quay,
   *  railing, parapet blocks, lamp posts with halos, and a tree / low
   *  boathouse beside — never in front of — the message. */
  private foregroundCache: { key: string; canvas: CanvasLike; x0: number; y0: number; plan: ForegroundPlan; tall: TallPiece[] } | null = null;

  /** The near-shore plan for the current scene (QA / tests). */
  foregroundPlan(city: City): ForegroundPlan | null {
    if (!this.geom) return null;
    return this.foregroundFor(city, this.geom, this.theme, this.backend).plan;
  }

  private foregroundFor(city: City, geom: SceneGeom, theme: Theme, backend: RendererBackend) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const sig = city.foreground.map((f) => `${f.x},${f.width},${f.height}`).join(";");
    // A failed GL draw can fall back in the same frame. The two backends
    // share the plan, but the detailed GL texture must not leak into 2D.
    const key = `${structureCacheKey(city, W, H, theme.id)}|${sig}|${backend}`;
    if (this.foregroundCache && this.foregroundCache.key === key) return this.foregroundCache;
    let min = Infinity;
    let max = -Infinity;
    for (const b of city.buildings) {
      if (!b.isDisplay) continue;
      const r = geom.buildingRects.get(b.id)!;
      min = Math.min(min, r.x);
      max = Math.max(max, r.x + r.w);
    }
    const plan = planForeground(cityGeometrySeed(city), this.foregroundScreenRects(city), W, H,
      Number.isFinite(min) ? { min, max } : null, theme.silhouette || geom.compact);
    const ext = Math.max(40, W * 0.08);
    const trees = theme.id === PAINTED_THEME && !geom.compact
      ? planPaintedTrees(city.seed, W, H, plan.shoreTop, plan.keepClear) : null;
    const cypress = theme.id === STARRY_THEME && !geom.compact
      ? planCypress(city.seed, W, H, plan.shoreTop, plan.keepClear) : null;
    // Tall painterly pieces (trees, cypress) get their own canvases cropped
    // to their bounds, so the per-frame blit stays as small as the quay's.
    const tall: TallPiece[] = [];
    const piece = (minX: number, minY: number, maxX: number, maxY: number, paint: (c: any) => void) => {
      const px0 = Math.floor(Math.max(-ext, minX)), py0 = Math.floor(minY);
      const pw = Math.ceil(Math.min(W + ext, maxX) - px0), ph = Math.ceil(maxY - py0);
      if (pw <= 0 || ph <= 0) return;
      const pc = createCanvas(pw, ph);
      const cx = pc.getContext("2d");
      cx.translate(-px0, -py0);
      paint(cx);
      tall.push({ canvas: pc, x0: px0, y0: py0 });
    };
    if (trees) for (const t of trees.trees) {
      const b = paintedTreeBounds(t);
      piece(b.minX, b.minY, b.maxX, b.maxY, (cx) => paintPaintedTrees(cx, { ...trees, trees: [t] }, W, H, ext, theme.foreground.fill));
    }
    if (cypress) {
      const pad = H * 0.02;
      piece(cypress.x - cypress.width - pad, cypress.base - cypress.height - pad, cypress.x + cypress.width + pad, cypress.base + pad,
        (cx) => paintCypress(cx, city.seed, cypress, W, H, ext));
    }
    const x0 = Math.floor(-ext);
    const y0 = Math.floor(plan.top - H * 0.04);
    const cw = Math.ceil(W + ext * 2);
    const ch = Math.ceil(H + Math.max(40, H * 0.08) - y0);
    const canvas = createCanvas(cw, ch);
    const c = canvas.getContext("2d");
    c.translate(-x0, -y0);
    this.paintForeground(c, plan, W, H, theme, ext, backend);
    if (trees) paintCafe(c, city.seed, W, H, plan.shoreTop, trees.clear, theme.foreground.fill);
    this.foregroundCache = { key, canvas, x0, y0, plan, tall };
    return this.foregroundCache;
  }

  private paintForeground(c: any, plan: ForegroundPlan, W: number, H: number, theme: Theme, ext: number, backend: RendererBackend): void {
    const art = ART_DIRECTION[theme.id];
    const rim = Math.max(0.5, H * 0.0014);
    const line = Math.max(0.6, H * 0.0013);
    const left = -ext;
    const width = W + ext * 2;
    const bottom = H + Math.max(40, H * 0.08);
    const { shoreTop, railTop } = plan;
    const lampRgb = art.distantLightRgb;
    // lamp halos first, so posts and railing stand dark against them
    for (const l of plan.lamps) {
      const hx = l.x + l.arm * H * 0.012;
      const hy = l.top + H * 0.006;
      const r = H * 0.034;
      const halo = c.createRadialGradient(hx, hy, 0, hx, hy, r);
      halo.addColorStop(0, `rgba(${lampRgb},${(art.shoreLight * 0.62).toFixed(3)})`);
      halo.addColorStop(0.3, `rgba(${lampRgb},${(art.shoreLight * 0.18).toFixed(3)})`);
      halo.addColorStop(1, `rgba(${lampRgb},0)`);
      c.fillStyle = halo;
      c.fillRect(hx - r, hy - r, r * 2, r * 2);
    }
    // trees and the low boathouse
    c.fillStyle = theme.foreground.fill;
    // Painted Night draws its own bare trees instead of the leafy crown.
    for (const tr of theme.id === PAINTED_THEME || theme.id === STARRY_THEME ? [] : plan.trees) {
      c.fillRect(tr.x - line, tr.trunkTop - H * 0.01, line * 2, shoreTop - tr.trunkTop + H * 0.012);
      // Split each round mass into sprays of leaves. Stay inside its
      // planned radius so the clear span and cached bounds still hold.
      const leaves = backend === "webgl2" ? mulberry32("quay-leaves") : null;
      c.beginPath();
      for (const [px, py, pr] of tr.puffs) {
        if (!leaves) {
          c.moveTo(px + pr, py);
          c.arc(px, py, pr, 0, Math.PI * 2);
          continue;
        }
        c.moveTo(px + pr * 0.56, py);
        c.arc(px, py, pr * 0.56, 0, Math.PI * 2);
        for (let i = 0; i < 28; i++) {
          const a = i * 2.4;
          const r = pr * (0.07 + leaves() * 0.15);
          const d = (pr - r) * (0.55 + leaves() * 0.45);
          const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
          c.moveTo(x + r, y);
          c.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      c.fill();
    }
    for (const sh of plan.sheds) {
      // walls, then a pitched roof whose eaves overhang the walls
      const eave = H * 0.008;
      const inner = sh.ridgeX < sh.x + sh.w / 2 ? sh.x + sh.w : sh.x;
      const wl = Math.min(sh.x, inner) + (inner > sh.x ? 0 : eave);
      const wr = Math.max(sh.x + sh.w, inner) - (inner > sh.x ? eave : 0);
      c.fillRect(wl, sh.wallTop, wr - wl, shoreTop - sh.wallTop + 1);
      c.beginPath();
      c.moveTo(sh.x - eave, sh.wallTop + eave * 0.5);
      c.lineTo(sh.ridgeX, sh.ridge);
      c.lineTo(sh.x + sh.w + eave, sh.wallTop + eave * 0.5);
      c.closePath();
      c.fill();
      if (backend === "webgl2") {
        // A fine glint along the roof and vertical timber joints.
        const eavesY = sh.wallTop + eave * 0.5;
        c.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * 0.65})`;
        c.beginPath();
        c.moveTo(sh.x - eave, eavesY);
        c.lineTo(sh.ridgeX, sh.ridge);
        c.lineTo(sh.x + sh.w + eave, eavesY);
        c.lineTo(sh.ridgeX, sh.ridge + rim);
        c.closePath();
        c.fill();
        c.fillStyle = `rgba(${art.edgeRgb},${art.edgeAlpha * 0.18})`;
        for (let x = wl + eave; x < wr; x += eave * 1.6) {
          c.fillRect(x, sh.wallTop + eave, rim, shoreTop - sh.wallTop - eave);
        }
        c.fillStyle = theme.foreground.fill;
      }
    }
    // railing: posts, top rail and a mid rail (Painted Night is an open
    // square, like the reference painting: no railing)
    if (theme.id !== PAINTED_THEME) {
      for (const x of plan.posts) c.fillRect(x, railTop, line, shoreTop - railTop + 1);
      c.fillRect(left, railTop, width, line * 1.2);
      c.globalAlpha = 0.7;
      c.fillRect(left, railTop + (shoreTop - railTop) * 0.5, width, line * 0.8);
      c.globalAlpha = 1;
    }
    // lamp posts and lanterns
    for (const l of plan.lamps) {
      c.fillRect(l.x - line * 0.75, l.top, line * 1.5, shoreTop - l.top + 1);
      const ax = l.arm > 0 ? l.x : l.x - H * 0.012;
      c.fillRect(ax, l.top, H * 0.012, line);
      const hx = l.x + l.arm * H * 0.012;
      c.fillRect(hx - H * 0.003, l.top, H * 0.006, H * 0.004);
    }
    // the quay: opaque from the coping down (it hides the water's light)
    c.fillStyle = theme.foreground.shore;
    c.fillRect(left, shoreTop, width, bottom - shoreTop);
    if (theme.id === "harbor-lights") paintHarborQuay(c, W, H, shoreTop, ext);
    // parapet blocks (the city's foreground shapes): solid wall segments
    c.fillStyle = theme.foreground.fill;
    for (const b of plan.parapets) {
      c.fillRect(b.x, b.y, b.w, shoreTop - b.y + 1);
      c.fillRect(b.x - rim, b.y, b.w + rim * 2, rim * 1.5);
    }
    // coping: a lit edge and a slightly paler cap stone, shadow beneath
    const cap = Math.max(1, H * 0.006);
    c.fillStyle = `rgba(${art.edgeRgb},${(art.edgeAlpha * 0.32).toFixed(3)})`;
    c.fillRect(left, shoreTop, width, cap);
    c.fillStyle = `rgba(${art.edgeRgb},${(art.edgeAlpha * 0.6).toFixed(3)})`;
    c.fillRect(left, shoreTop, width, rim);
    for (const b of plan.parapets) c.fillRect(b.x, b.y, b.w, rim);
    c.fillStyle = "rgba(0,0,0,0.35)";
    c.fillRect(left, shoreTop + cap, width, Math.max(0.5, H * 0.003));
    // stone courses on the quay face, fading into the dark below
    const face = shoreTop + cap + H * 0.003;
    if (!theme.silhouette && face < H) {
      c.fillStyle = `rgba(${art.edgeRgb},${(art.edgeAlpha * 0.16).toFixed(3)})`;
      const mid = face + (H - face) * 0.48;
      c.fillRect(left, mid, width, rim * 0.8);
      plan.joints.forEach((x, i) => {
        const y0 = i % 2 ? face : mid;
        const y1 = i % 2 ? mid : H;
        c.fillRect(x, y0, rim * 0.8, y1 - y0);
      });
    }
    // light pools on the coping under each lamp
    for (const l of plan.lamps) {
      const hx = l.x + l.arm * H * 0.012;
      const r = H * (backend === "webgl2" ? 0.127 : 0.05);
      const pool = c.createRadialGradient(hx, shoreTop, 0, hx, shoreTop, r);
      pool.addColorStop(0, `rgba(${lampRgb},${(art.shoreLight * (backend === "webgl2" ? 0.65 : 0.3)).toFixed(3)})`);
      pool.addColorStop(1, `rgba(${lampRgb},0)`);
      c.fillStyle = pool;
      c.fillRect(hx - r, shoreTop, r * 2, cap + H * 0.004);
    }
    // lantern glass and the boathouse window, last
    c.fillStyle = `rgba(${lampRgb},${Math.min(0.95, art.shoreLight * 1.7).toFixed(3)})`;
    for (const l of plan.lamps) {
      const hx = l.x + l.arm * H * 0.012;
      c.fillRect(hx - H * 0.0022, l.top + H * 0.004, H * 0.0044, H * 0.0045);
    }
    c.fillStyle = `rgba(${lampRgb},${(art.shoreLight * 0.55).toFixed(3)})`;
    for (const sh of plan.sheds) if (sh.window) c.fillRect(...sh.window);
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
    const fg = this.foregroundFor(city, geom, theme, "canvas2d");
    ctx.save();
    if (geom.compact) {
      const H = this.canvas.height;
      const t = compactShoreTransform(cam, W);
      ctx.translate(W / 2 + t.tx, H);
      ctx.scale(t.s, t.s);
      ctx.translate(-W / 2, -H);
    } else this.applyLayer(ctx, cam, PARALLAX.foreground, W, geom.horizon);
    for (const t of fg.tall) ctx.drawImage(t.canvas, t.x0, t.y0);
    ctx.drawImage(fg.canvas, fg.x0, fg.y0);
    if (city.blueprint?.theme.id === "winter-letter") {
      paintWinterTrain(ctx, timeMs, W, this.canvas.height, fg.plan.shoreTop);
    }
    ctx.restore();
  }

  private drawFog(ctx: any, field: WeatherField, W: number, H: number, passScale: number, timeMs = 0, horizon = H * .78): void {
    for (const band of field.fogBands) {
      const cy = band.y * H + (horizon - H * .78) * .65 + H * band.drift * Math.sin(timeMs * .00035);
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
    ctx: any, city: City, field: WeatherField, geom: SceneGeom, W: number, H: number,
    timeMs: number, cam: CameraTransform, pass: "far" | "front" | "all" = "all",
    particles: ParticleScreen[] = weatherParticlesAt(field, timeMs, W, H),
  ): void {
    if (!particles.length) return;
    const t = layerTransform(cam, PARALLAX.display, W, H);
    const displayRects = pass === "far" ? [] : city.buildings.filter(b => b.isDisplay).map(b => {
      const r = geom.buildingRects.get(b.id)!;
      return transformBounds({ minX: r.x, minY: r.top, maxX: r.x + r.w, maxY: r.top + r.h }, t, W / 2, geom.horizon);
    });
    const isRain = field.kind === "light-rain" || field.kind === "heavy-rain";
    // Include the actual drawn half-width/radius and an antialias fringe.
    // Use the effective display transform, including on scaled exports.
    const overDisplay = (p: ParticleScreen): boolean => particleOverDisplay(p, displayRects, isRain, H);
    const accept = (p: ParticleScreen) => pass === "all" || (pass === "far" ? p.depth === 0 : p.depth !== 0);
    const rgb = ART_DIRECTION[this.theme.id].weatherRgb;
    if (isRain && typeof ctx.stroke === "function") {
      // Six production paths; keep legacy 1px particles in separate buckets.
      const buckets: ParticleScreen[][] = Array.from({ length: 8 }, () => []);
      const density = .35 + .65 * field.intensity;
      particles.forEach((p, i) => {
        if (!accept(p)) return;
        const over = overDisplay(p);
        if (over && i % 2 === 0) return;
        buckets[(p.depth ?? 3) * 2 + (over ? 1 : 0)]!.push(p);
      });
      for (let i = 0; i < buckets.length; i++) {
        const bucket = buckets[i]!;
        if (!bucket.length) continue;
        const first = bucket[0]!, legacy = first.depth === undefined;
        const d = WEATHER_DEPTHS[first.depth ?? 2];
        ctx.lineWidth = rainStrokeWidth(first, H);
        const alpha = (i % 2 ? .22 * DISPLAY_WEATHER_ALPHA : field.kind === "heavy-rain" ? .30 : .22)
          * density * (legacy ? 1 : d.opacity * WEATHER_STYLES[this.theme.id].opacity);
        ctx.strokeStyle = `rgba(${rgb},${alpha})`;
        ctx.beginPath();
        for (const p of bucket) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.len * .1, p.y + p.len);
        }
        ctx.stroke();
      }
    } else if (!isRain) {
      for (const p of particles) {
        if (!accept(p)) continue;
        ctx.globalAlpha = overDisplay(p) ? p.alpha * DISPLAY_WEATHER_ALPHA : p.alpha;
        ctx.fillStyle = p.depth === 0 ? `rgb(${rgb})` : "#f4f7ff";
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
    this.painting?.destroy();
    this.painting = null;
    this.architecture.destroy();
    this.staticCache = null;
    this.structureCache = null;
    this.structureReflect = null;
    this.staticKey = "";
    this.structureKey = "";
    this.geom = null;
    this.cityRef = null;
    this.bloomGradientCache = null;
    this.reflectionFadeCache = null;
    this.bloomBufs = null;
    this.glowSprites.clear();
    this.vignetteCache = null;
    this.grainFrame = null;
    this.citySkyGlowCache = null;
    this.backdrop = null;
    this.weatherField = null;
    this.weatherKey = "";
    this.glScene?.destroy();
    this.glScene = null;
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
