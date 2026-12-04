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

export interface City {
  seed: number;
  layout: LayoutMode;
  worldWidth: number;
  worldHeight: number;
  buildings: Building[];
  foreground: ForegroundShape[];
}

/** Design-space height the renderer scales from. */
export const WORLD_HEIGHT = 540;

// Window geometry (world px). Pitch 10x14 — a 16x16 glyph needs a facade
// at least ~170px wide / ~230px tall, which the layout builders guarantee
// for display buildings.
const WIN_W = 7;
const WIN_H = 10;
const GAP_X = 3;
const GAP_Y = 4;
const MARGIN_X = 4;
const MARGIN_Y = 5;
const PITCH_X = WIN_W + GAP_X;
const PITCH_Y = WIN_H + GAP_Y;

export const AMBIENT_COLORS = ["#ffd9a0", "#ffc98a", "#fff0c8", "#f7b267", "#ffe4b3"];

const TYPE_STYLE: Record<
  BuildingType,
  { material: Material; facade: FacadeType; roofs: RoofType[]; ambientLit: number }
> = {
  "modern-glass": { material: "glass", facade: "curtain-glass", roofs: ["flat", "crown", "antenna"], ambientLit: 0.16 },
  office: { material: "metal", facade: "grid", roofs: ["flat", "antenna"], ambientLit: 0.12 },
  residential: { material: "concrete", facade: "punched", roofs: ["flat"], ambientLit: 0.3 },
  twin: { material: "glass", facade: "curtain-glass", roofs: ["crown", "flat", "spire"], ambientLit: 0.16 },
  stepped: { material: "metal", facade: "banded", roofs: ["stepped"], ambientLit: 0.14 },
  tower: { material: "glass", facade: "curtain-glass", roofs: ["spire", "antenna"], ambientLit: 0.15 },
  "low-rise": { material: "concrete", facade: "punched", roofs: ["flat"], ambientLit: 0.32 },
  futuristic: { material: "metal", facade: "banded", roofs: ["crown", "spire"], ambientLit: 0.18 },
};

interface BuildingSpec {
  type: BuildingType;
  width: number;
  height: number;
  isDisplay: boolean;
  stratum: Stratum;
}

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
    opts: { minDisplayCols?: number } = {},
  ): City {
    const rnd = mulberry32(seed);
    // A display facade must fit a complete configured glyph, not half of
    // one — and, in a show with English words (U7), at least
    // minDisplayCols columns so two ordinary letters share a facade.
    const displayCols = Math.max(matrixSize, opts.minDisplayCols ?? 0);
    let specs = this.planLayout(rnd, count, layout).map(spec => spec.isDisplay ? {
      ...spec,
      width: Math.max(spec.width, MARGIN_X * 2 + displayCols * PITCH_X - GAP_X),
      height: Math.max(spec.height, MARGIN_Y * 2 + matrixSize * PITCH_Y - GAP_Y),
    } : spec);
    if (aspect !== undefined && Number.isFinite(aspect) && aspect > 0) {
      const plannedHeight = Math.max(WORLD_HEIGHT, ...specs.map(s => s.height));
      const target = (1.45 * aspect * plannedHeight) / 0.74;
      const gapOf = (s: BuildingSpec) => (s.stratum === "foreground" ? 26 : 13);
      const totalOf = (list: BuildingSpec[]) =>
        list.reduce((sum, s, i) => sum + s.width + (i > 0 ? gapOf(s) : 0), 0);
      const list = [...specs];
      while (list.length > 1 && totalOf(list) > target * 1.15) {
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
      specs = list;
    }
    const buildings: Building[] = [];
    let x = 0;
    specs.forEach((spec, i) => {
      const gap = spec.stratum === "foreground" ? 26 : 6 + Math.floor(rnd() * 14);
      if (i > 0) x += gap;
      buildings.push(this.buildBuilding(rnd, `b${i}`, x, spec));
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
    return { seed, layout, worldWidth, worldHeight, buildings, foreground };
  }

  private planLayout(
    rnd: () => number,
    count: number,
    layout: LayoutMode,
  ): BuildingSpec[] {
    const types: BuildingType[] = [
      "modern-glass", "office", "residential", "twin",
      "stepped", "tower", "low-rise", "futuristic",
    ];
    const pick = () => types[Math.floor(rnd() * types.length)]!;
    const bg = (hMin = 90, hMax = 300): BuildingSpec => ({
      type: pick(),
      width: 40 + Math.floor(rnd() * 50),
      height: hMin + Math.floor(rnd() * (hMax - hMin)),
      isDisplay: false,
      stratum: "mid",
    });
    const display = (
      type: BuildingType,
      width: number,
      height: number,
    ): BuildingSpec => ({ type, width, height, isDisplay: true, stratum: "display" });

    switch (layout) {
      case "single-tower": {
        const specs: BuildingSpec[] = [];
        const nBg = Math.max(4, Math.floor(count / 3));
        for (let i = 0; i < nBg; i++) specs.push(bg(80, 240));
        specs.push(display("tower", 210, 470));
        for (let i = 0; i < nBg; i++) specs.push(bg(80, 240));
        return specs;
      }
      case "twin-towers": {
        const specs: BuildingSpec[] = [bg(80, 220)];
        const h = 420 + Math.floor(rnd() * 40);
        specs.push(display("twin", 128, h));
        specs.push(display("twin", 128, h - Math.floor(rnd() * 24)));
        specs.push(bg(80, 220), bg(80, 260));
        return specs;
      }
      case "continuous-group": {
        const specs: BuildingSpec[] = [bg(90, 260)];
        const n = 4 + Math.floor(rnd() * 2); // 4-5 display buildings
        for (let i = 0; i < n; i++)
          specs.push(display(pick(), 104 + Math.floor(rnd() * 16), 330 + Math.floor(rnd() * 90)));
        specs.push(bg(90, 260));
        return specs;
      }
      case "skyline":
      default: {
        const specs: BuildingSpec[] = [];
        const displayStart = Math.floor(count / 3);
        const displayCount = Math.max(3, Math.floor(count / 4));
        for (let i = 0; i < count; i++) {
          const isDisplay = i >= displayStart && i < displayStart + displayCount;
          if (isDisplay) {
            // Hero towers: wide enough (>=16 window cols) to carry a full
            // 16x16 glyph on ONE facade, so strokes are never split by a
            // building gap (spec §5.2).
            const width = 168 + Math.floor(rnd() * 40);
            const height = Math.max(320, 120 + Math.floor(rnd() * 260));
            specs.push(display(pick(), width, height));
          } else {
            specs.push(bg());
          }
        }
        return specs;
      }
    }
  }

  private buildBuilding(
    rnd: () => number,
    id: string,
    x: number,
    spec: BuildingSpec,
  ): Building {
    const style = TYPE_STYLE[spec.type];
    const { width } = spec;
    const cols = Math.max(4, Math.floor((width - MARGIN_X * 2 + GAP_X) / PITCH_X));
    const rows = Math.max(6, Math.floor((spec.height - MARGIN_Y * 2 + GAP_Y) / PITCH_Y));
    // Display facades end exactly one margin below their last window row, so
    // all display heights differ by whole row pitches and text spanning
    // several of them lines up row for row (mapping/rows.ts). Same rows,
    // the slack below the bottom row (< one pitch) is trimmed.
    const height = spec.isDisplay ? MARGIN_Y * 2 + rows * PITCH_Y - GAP_Y : spec.height;
    const roof =
      spec.type === "stepped"
        ? "stepped"
        : style.roofs[Math.floor(rnd() * style.roofs.length)]!;
    const antennaHeight =
      roof === "antenna" ? 26 + Math.floor(rnd() * 22) : roof === "spire" ? 20 + Math.floor(rnd() * 14) : 0;
    const depth =
      spec.stratum === "display" ? 0.55 + rnd() * 0.15 : spec.stratum === "foreground" ? 0.95 : 0.25 + rnd() * 0.3;
    const windows: WindowCell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rnd() < style.ambientLit;
        windows.push({
          row: r,
          col: c,
          x: MARGIN_X + c * PITCH_X,
          y: MARGIN_Y + r * PITCH_Y,
          width: WIN_W,
          height: WIN_H,
          baseBrightness: lit ? 0.3 + rnd() * 0.45 : 0,
          currentBrightness: 0,
          targetBrightness: 0,
          color: AMBIENT_COLORS[Math.floor(rnd() * AMBIENT_COLORS.length)]!,
          animState: lit ? "ambient" : "off",
          isText: false,
          isDisplayCandidate: spec.isDisplay,
          ambientSeed: rnd(),
          ambientPeriodSec: 24 + rnd() * 66,
          ambientPhase: rnd() * Math.PI * 2,
        });
      }
    }
    return {
      id,
      x,
      y: 0,
      width,
      height,
      floors: rows,
      windowRows: rows,
      windowCols: cols,
      windowWidth: WIN_W,
      windowHeight: WIN_H,
      windowGapX: GAP_X,
      windowGapY: GAP_Y,
      type: spec.type,
      material: style.material,
      facade: style.facade,
      roof,
      antennaHeight,
      depth,
      stratum: spec.stratum,
      ambientLight: { level: style.ambientLit, tint: "#ffca7a" },
      isDisplay: spec.isDisplay,
      windows,
    };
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
