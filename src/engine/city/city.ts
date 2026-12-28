import { buildBuilding } from "./building";
import { planLayout, type BuildingSpec } from "./layoutPlan";
import { CLASSIC_WINDOWS, fitDisplayBounds, planWindowGrid, windowMetrics, windowScale, type WindowMetrics } from "./windowGrid";
import { COMPACT_ASPECT, focusDisplayRun, displayRhythm } from "./portraitComposition";
import { planWinterHouse, type WinterRoof } from "./winterArchitecture";
import { planHarborPlot, selectLighthousePlot, type HarborRoof } from "./harborArchitecture";
import { planMoonlitTower, type MoonlitRoof } from "./moonlitArchitecture";
import { planNeonTower, type NeonRoof } from "./neonArchitecture";
import { composeNoirVolume, selectNoirMonoliths, type NoirVolume } from "./noirArchitecture";
import { planDecoTower, type DecoRoof } from "./decoArchitecture";
import type { ThemeId } from "../config/showConfig";
export { AMBIENT_COLORS } from "./building";

// Seeded RNG: mulberry32 (32-bit, deterministic across JS engines for integer ops)
export function hashSeed(seed: number | string): number {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function mulberry32(seed: number | string) {
  let a = hashSeed(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BuildingType =
  | "modern-glass"
  | "office"
  | "residential"
  | "twin"
  | "stepped"
  | "tower"
  | "low-rise"
  | "futuristic";
export type Material = "glass" | "concrete" | "metal";
export type FacadeType = "curtain-glass" | "grid" | "punched" | "banded";
export type RoofType = "flat" | "spire" | "antenna" | "stepped" | "crown";
export type LayoutMode =
  | "single-tower"
  | "twin-towers"
  | "continuous-group"
  | "skyline";
export type Stratum = "mid" | "display" | "foreground";

export interface WindowCell {
  row: number;
  col: number;
  /** position/size inside the building, world px, origin top-left of facade */
  x: number;
  y: number;
  width: number;
  height: number;
  baseBrightness: number;
  currentBrightness: number;
  targetBrightness: number;
  color: string;
  animState: "ambient" | "text" | "off" | "transition";
  isText: boolean;
  isDisplayCandidate: boolean;
  /** seeded ambient-life parameters (deterministic flicker/toggle) */
  ambientSeed: number;
  ambientPeriodSec: number;
  ambientPhase: number;
}

export interface Building {
  id: string;
  /** world position: left edge x, ground baseline y (world units, y grows up from ground) */
  x: number;
  y: number;
  width: number;
  height: number;
  floors: number;
  windowRows: number;
  windowCols: number;
  windowWidth: number;
  windowHeight: number;
  windowGapX: number;
  windowGapY: number;
  type: BuildingType;
  material: Material;
  facade: FacadeType;
  roof: RoofType;
  /** antenna mast height in world px (0 when roof is not antenna/spire) */
  antennaHeight: number;
  /** U13c themed decorative roof above the facade. */
  winterRoof?: WinterRoof;
  harborRoof?: HarborRoof;
  moonlitRoof?: MoonlitRoof;
  neonRoof?: NeonRoof;
  decoRoof?: DecoRoof;
  /** Minimal Noir decorative volumes need no window grid. */
  noirVolume?: NoirVolume;
  /** The old conservative obstacle envelope preserves firework targets and timing. */
  fireworkRoofEnvelope?: number;
  /** A narrowed decorative tower still reserves its original obstacle span. */
  fireworkRoofSpan?: { x: number; width: number };
  /** pseudo-depth 0..1 — drives parallax factor + side shading */
  depth: number;
  stratum: Stratum;
  ambientLight: { level: number; tint: string };
  isDisplay: boolean;
  windows: WindowCell[];
}

export interface ForegroundShape {
  x: number;
  width: number;
  height: number;
  depth: number;
}

/** Stored in city.layout as a literal in existing share formats. */
export const GOLD_LAYOUT = "midnight-gold-v1";
/** 鎏金水岸 with the residential waterfront of docs/WATERFRONT.md, which new
 *  letters carry. The blueprint is v1's, so without WebGL2 both look alike.
 *  Letters sent with v1 keep the picture they were sent with. */
export const WATERFRONT_LAYOUT = "midnight-gold-v2";

export const NOIR_LAYOUT = "minimal-noir-v1";
export const NEON_LAYOUT = "neon-future-v1";
export const HARBOR_LAYOUT = "harbor-lights-v1";
export const MOON_LAYOUT = "moonlit-city-v1";
export const WINTER_LAYOUT = "winter-letter-v1";
export const BLUEPRINT_THEMES = {
  [GOLD_LAYOUT]: "midnight-gold",
  // After v1: the last layout of a theme is the one its card chooses.
  [WATERFRONT_LAYOUT]: "midnight-gold",
  [NOIR_LAYOUT]: "minimal-noir",
  [NEON_LAYOUT]: "neon-future",
  [HARBOR_LAYOUT]: "harbor-lights",
  [MOON_LAYOUT]: "moonlit-city",
  [WINTER_LAYOUT]: "winter-letter",
} as const satisfies Record<string, ThemeId>;

export function isBlueprintLayout(layout: string): layout is keyof typeof BLUEPRINT_THEMES {
  return Object.hasOwn(BLUEPRINT_THEMES, layout);
}

export function isCityLayout(layout: string, theme: ThemeId): boolean {
  return isLayoutMode(layout) || (isBlueprintLayout(layout) && BLUEPRINT_THEMES[layout] === theme);
}

export interface City {
  /** Authored shots supply the same projection to the player and both backends. */
  blueprint?: {
    key: string;
    theme: import("../themes/themes").Theme;
    composition: import("./cityBlueprint").CityComposition;
  };
  seed: number;
  layout: LayoutMode;
  worldWidth: number;
  worldHeight: number;
  buildings: Building[];
  foreground: ForegroundShape[];
  /** U18d: pane size relative to the classic 16-matrix pane (default 1). */
  windowScale?: number;
}

/** Layout/scene randomness is versioned separately from the user's lighting seed. */
export function cityGeometrySeed(city: Pick<City, "seed" | "blueprint">): number {
  return city.blueprint ? hashSeed(`blueprint-geometry|${city.blueprint.key}`) : city.seed;
}

/** Rise of the crown drawn on a stepped roof, in world units: setbacks of
 *  up to 17% of the height, but never taller than a fifth of the width, so
 *  a tall message tower gets a crown, not a second building on its roof. */
export function steppedCrownRise(b: Pick<Building, "height" | "width">): number {
  return Math.min(b.height * 0.17, b.width * 0.2);
}

/** How far a building's roof reaches above its facade, in world units:
 *  its mast, or the crown the renderer draws for a stepped or crowned
 *  (at most 12 units) roof. Themed decorative buildings carry their own
 *  conservative fireworkRoofEnvelope. */
export function roofEnvelope(b: Building): number {
  if (b.fireworkRoofEnvelope !== undefined) return b.fireworkRoofEnvelope;
  const crown = b.roof === "stepped" || b.type === "stepped" ? Math.ceil(steppedCrownRise(b)) : b.roof === "crown" ? 12 : 0;
  return b.height + Math.max(b.antennaHeight, crown);
}

/** Design-space height the renderer scales from. */
export const WORLD_HEIGHT = 540;

export class CityGenerator {
  /**
   * @param aspect optional stage aspect (width/height) the city is composed
   * for (M4). The renderer scales X by W/worldWidth and Y by
   * (H*0.74)/worldHeight, so window proportions only survive when
   * worldWidth ≈ 1.45 * aspect * worldHeight / 0.74 (1.45 is the anisotropy
   * of the proven 16:9 composition). When the natural skyline is much wider
   * than that target — portrait stages — the outermost non-display buildings
   * are dropped (edge ambience first; the display cluster and anything
   * between its towers is never touched, so text mapping is unaffected).
   * Display facades are the physical floor: if they alone exceed the
   * target, the world stays that wide. Omitting `aspect` keeps the exact
   * pre-M4 composition.
   */
  generate(
    seed: number, count = 18, layout: LayoutMode = "skyline", matrixSize = 16, aspect?: number,
    opts: { minDisplayCols?: number; theme?: ThemeId; displayDemand?: readonly number[]; letterSpacing?: number; skyWords?: boolean } = {},
  ): City {
    const rnd = mulberry32(seed);
    // U18d: finer glyph matrices get proportionally smaller windows.
    const metrics = windowMetrics(windowScale(matrixSize));
    const planSpecs = (planRnd: () => number, m: WindowMetrics, glyph: number, minCols: number, spacing: number): BuildingSpec[] => {
      // A display facade must fit a complete configured glyph, not half of
      // one — and, in a show with English words (U7), at least
      // minDisplayCols columns so two ordinary letters share a facade.
      const displayCols = Math.max(glyph, minCols);
      let specs = planLayout(planRnd, count, layout).map(spec => spec.isDisplay ? {
        ...spec,
        ...fitDisplayBounds(spec.width, spec.height, displayCols, glyph, m),
      } : spec);
      if (aspect !== undefined && Number.isFinite(aspect) && aspect > 0) {
        const gapOf = (s: BuildingSpec) => (s.stratum === "foreground" ? 26 : 13);
        const totalOf = (list: BuildingSpec[]) =>
          list.reduce((sum, s, i) => sum + s.width + (i > 0 ? gapOf(s) : 0), 0);
        const trim = (source: BuildingSpec[], limit: number) => {
          const list = [...source];
          while (list.length > 1 && totalOf(list) > limit) {
            const dispIdx = list.map((s, i) => (s.isDisplay ? i : -1)).filter(i => i >= 0);
            if (!dispIdx.length) break;
            const lo = Math.min(...dispIdx);
            const hi = Math.max(...dispIdx);
            let left = -1;
            let right = -1;
            for (let i = 0; i < lo; i++) if (!list[i]!.isDisplay) { left = i; break; }
            for (let i = list.length - 1; i > hi; i--) if (!list[i]!.isDisplay) { right = i; break; }
            if (left < 0 && right < 0) break;
            const dropLeft = left >= 0 && (right < 0 || lo - left >= right - hi);
            list.splice(dropLeft ? left : right, 1);
          }
          return list;
        };
        const target = (1.45 * aspect * Math.max(WORLD_HEIGHT, ...specs.map(s => s.height))) / 0.74;
        let limit = target * 1.15;
        if (aspect < COMPACT_ASPECT) {
          // U14g: compact shots keep only the display towers the show's text
          // needs (static units only; scroll and Latin-word shows pass no
          // demand), then give the remaining towers a silhouette rhythm. Both
          // use separate seeded streams and run before the city stream builds
          // any building; landscape stages are untouched. The restored
          // skyline may not make the shot wider than the full display wall
          // did, so glyphs never shrink to make room for decoration.
          if (opts.displayDemand) {
            const focused = focusDisplayRun(specs, opts.displayDemand, glyph, spacing, mulberry32(`${seed}|u14g-focus`), m);
            if (focused !== specs) { limit = Math.min(limit, totalOf(trim(specs, limit))); specs = focused; }
          }
          if (layout !== "twin-towers" && !opts.skyWords) specs = displayRhythm(specs, mulberry32(`${seed}|u14g-rhythm`), m);
        }
        specs = trim(specs, limit);
      }
      return specs;
    };
    let specs = planSpecs(rnd, metrics, matrixSize, opts.minDisplayCols ?? 0, opts.letterSpacing ?? 2);
    // U18d: plan the classic (16-matrix) city alongside, from its own copy of
    // the seed stream, so finer panes advance the city stream exactly as the
    // classic grid does: the same seed gives the same skyline at every size.
    let streamCells: number[] | undefined;
    if (metrics.scale !== 1) {
      const k = metrics.scale;
      const classic = planSpecs(mulberry32(seed), CLASSIC_WINDOWS, 16, Math.round((opts.minDisplayCols ?? 0) * k), Math.round((opts.letterSpacing ?? 2) * k));
      if (classic.length === specs.length && classic.every((c, i) => c.isDisplay === specs[i]!.isDisplay && c.type === specs[i]!.type)) {
        streamCells = classic.map(c => { const g = planWindowGrid(c.width, c.height, c.isDisplay); return g.rows * g.cols; });
      }
    }
    const buildings: Building[] = [];
    let x = 0;
    specs.forEach((spec, i) => {
      const gap = spec.stratum === "foreground" ? 26 : 6 + Math.floor(rnd() * 14);
      if (i > 0) x += gap;
      buildings.push(buildBuilding(rnd, `b${i}`, x, spec, metrics, streamCells?.[i]));
      x += spec.width;
    });
    const worldWidth = Math.max(1, x);
    // Foreground silhouettes: a few low, dark, near-camera blocks (§4.2 layer 5).
    const foreground: ForegroundShape[] = [];
    const fgCount = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < fgCount; i++) {
      foreground.push({
        x: Math.floor(rnd() * worldWidth),
        width: 46 + Math.floor(rnd() * 58),
        height: 20 + Math.floor(rnd() * 26),
        depth: 0.9 + rnd() * 0.1,
      });
    }
    const worldHeight = Math.max(WORLD_HEIGHT, ...buildings.map((b) => b.height + b.antennaHeight));
    // Derive winter's neighbourhood after the legacy layout, edge trimming
    // and RNG sequence have finished. Every display building and every plot
    // retains its coordinates, IDs, grid and ambient stream; even the city
    // scale and firework obstacle envelope remain unchanged.
    // Painted Night and Starry Night share the old-town houses (each on its
    // own seed stream, no snow).
    if (opts.theme === "winter-letter" || opts.theme === "painted-night" || opts.theme === "starry-night") {
      const tag = opts.theme === "winter-letter" ? "u13c-winter" : opts.theme;
      for (const [i, b] of buildings.entries()) {
        const houseRnd = mulberry32(`${seed}|${tag}|${b.id}`);
        const plan = planWinterHouse(b, houseRnd);
        if (!plan) continue;
        const house = buildBuilding(houseRnd, b.id, b.x, plan.spec, metrics);
        buildings[i] = { ...house, depth: b.depth, winterRoof: plan.roof, fireworkRoofEnvelope: plan.envelope };
      }
    }
    if (opts.theme === "harbor-lights") {
      // The original city and its aspect crop are complete. Use a separate
      // seeded stream for each retained plot; never perturb display windows.
      const lightId = selectLighthousePlot(buildings);
      for (const [i, b] of buildings.entries()) {
        const harborRnd = mulberry32(`${seed}|u13c-harbor|${b.id}`);
        const plan = planHarborPlot(b, b.id === lightId, harborRnd);
        if (!plan) continue;
        const warehouse = buildBuilding(harborRnd, b.id, b.x, plan.spec, metrics);
        buildings[i] = { ...warehouse, depth: b.depth, harborRoof: plan.roof, fireworkRoofEnvelope: plan.envelope };
      }
    }
    if (opts.theme === "moonlit-city") {
      for (const [i, b] of buildings.entries()) {
        const towerRnd = mulberry32(`${seed}|u13c-moonlit|${b.id}`);
        const plan = planMoonlitTower(b, towerRnd);
        if (!plan) continue;
        const tower = buildBuilding(towerRnd, b.id, plan.x, plan.spec, metrics);
        // Suppress legacy random antennae: the custom crown is the actual roof.
        buildings[i] = { ...tower, roof: "flat", antennaHeight: 0, depth: b.depth,
          moonlitRoof: plan.roof, fireworkRoofEnvelope: plan.envelope, fireworkRoofSpan: plan.span };
      }
    }
    if (opts.theme === "neon-future") {
      // The original display layout is final. Each decorative core and
      // supported cantilever uses its own independent per-ID seed stream.
      for (const [i, b] of buildings.entries()) {
        const towerRnd = mulberry32(`${seed}|u13c-neon|${b.id}`);
        const plan = planNeonTower(b, towerRnd);
        if (!plan) continue;
        const tower = buildBuilding(towerRnd, b.id, plan.x, plan.spec, metrics);
        buildings[i] = { ...tower, roof: "flat", antennaHeight: 0, depth: b.depth,
          neonRoof: plan.roof, fireworkRoofEnvelope: plan.envelope, fireworkRoofSpan: plan.span };
      }
    }
    if (opts.theme === "minimal-noir") {
      // Keep the complete original display layout, city extents and
      // firework obstacle envelopes. Sculpt only the decorative plots.
      const anchors = selectNoirMonoliths(buildings);
      for (const [i, b] of buildings.entries()) {
        const noirRnd = mulberry32(`${seed}|u13c-noir|${b.id}`);
        buildings[i] = composeNoirVolume(b, anchors.has(b.id), noirRnd);
      }
    }
    if (opts.theme === "midnight-gold") {
      // Carve stepped Art Deco crowns from decorative plots without
      // moving any message tower or changing the original obstacle envelope.
      for (const [i, b] of buildings.entries()) {
        const decoRnd = mulberry32(`${seed}|u13c-deco|${b.id}`);
        const plan = planDecoTower(b, decoRnd);
        if (!plan) continue;
        const tower = buildBuilding(decoRnd, b.id, b.x, plan.spec, metrics);
        buildings[i] = { ...tower, material: "concrete", roof: "flat", antennaHeight: 0, depth: b.depth,
          decoRoof: plan.roof, fireworkRoofEnvelope: plan.envelope };
      }
    }
    return { seed, layout, worldWidth, worldHeight, buildings, foreground, windowScale: metrics.scale };
  }


}

/**
 * Layout recommendation (spec §4.3): driven by total text length and
 * playback mode. Deterministic — same inputs, same layout.
 */
export function recommendLayout(opts: {
  totalGraphemes: number;
  mode: string;
  /** longest Latin word lit whole on the facade (U7), in letters */
  facadeWordLetters?: number;
  /** U7: some word blooms as a firework and wants open sky */
  skyWords?: boolean;
}): LayoutMode {
  const { totalGraphemes, mode } = opts;
  const word = opts.facadeWordLetters ?? 0;
  if (mode === "scroll") return "skyline";
  if ((mode === "per-char" || mode === "per-word") && (word > 0 || opts.skyWords)) {
    // Proportional letters, 2–3 per building: longer words (up to 8
    // letters, so up to 4 towers) need the 4–5 building group; short words fit the twin towers, whose tall roofs
    // leave little sky — a show with fireworks takes the lower skyline.
    if (word > 2) return "continuous-group";
    return opts.skyWords ? "skyline" : "twin-towers";
  }
  if (mode === "per-char" || mode === "per-word") {
    return totalGraphemes <= 2 ? "single-tower" : "twin-towers";
  }
  // whole / per-line: the full text must fit across the facade at once
  if (totalGraphemes <= 4) return "continuous-group";
  return "skyline";
}

export const LAYOUT_MODES: LayoutMode[] = [
  "single-tower",
  "twin-towers",
  "continuous-group",
  "skyline",
];
export function isLayoutMode(v: string): v is LayoutMode {
  return (LAYOUT_MODES as string[]).includes(v);
}
/** Resolve a ShowConfig city.layout value ('auto' or a mode) to a concrete mode. */
export function resolveLayout(
  layout: string,
  ctx: { totalGraphemes: number; mode: string; facadeWordLetters?: number; skyWords?: boolean },
): LayoutMode {
  if (isLayoutMode(layout)) return layout;
  return recommendLayout(ctx); // 'auto' and any unknown value
}
