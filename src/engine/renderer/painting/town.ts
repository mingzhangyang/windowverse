// The city as a painter blocks it in: houses with roofs, and windows large
// enough to be one touch of the brush. Widths, heights and the addresses of
// the lit windows come from the show's own city, so the writing stays where
// the timeline and the camera expect it.
import type { PlaybackUnit } from "../../engine";
import { mulberry32, type City } from "../../city/city";
import { sceneProjection } from "../composition";

/** One painted window. It stands for a block of the city's window cells. */
export interface Pane {
  x: number; y: number; w: number; h: number;
  /** the cells whose light it shows */
  keys: string[];
  /** its house carries the writing */
  display: boolean;
  /** a house number, 0 … */
  house: number;
}
export type Roof = "gable" | "steep" | "mansard" | "step" | "bell";
export interface House {
  id: string; x: number; w: number; top: number; display: boolean;
  /** 0 far … 1 near */
  depth: number;
  roof: Roof;
  /** height of the roof above the wall */
  rise: number;
  chimney: number;
  panes: Pane[];
}
export interface Town {
  /** the picture's own size: its short side is 1080 */
  W: number; H: number;
  /** the size of things: strokes, people, windows */
  u: number;
  horizon: number;
  houses: House[];
  /** the span kept free of anything tall: the writing and its reflection */
  keep: { min: number; max: number };
  /** the highest roof over the writing */
  crest: number;
  /** the part of the sky where fireworks will write words */
  words: { left: number; right: number; top: number; bottom: number } | null;
  portrait: boolean;
  seed: number;
}

/** The city's projection onto the picture: x = ox + X · sx, y = horizon − Y · sy.
 *  Tall houses are painted wider than the towers they stand for, as far as
 *  the picture has room: `wide` is the factor, `flat` the city's own lens,
 *  which words written in the sky keep. */
export interface Lens { sx: number; sy: number; ox: number; horizon: number; wide: number; flat: { sx: number; ox: number } }
export function pictureSize(aspect: number): [number, number] { return aspect >= 1 ? [1080 * aspect, 1080] : [1080, 1080 / aspect]; }
export function lensFor(city: City, aspect: number, waterBand: number): Lens {
  const [W, H] = pictureSize(aspect), p = sceneProjection(city, W, H, waterBand), flat = { sx: p.scaleX, ox: p.offsetX };
  let min = Infinity, max = -Infinity;
  for (const b of city.buildings) if (b.isDisplay) { min = Math.min(min, b.x); max = Math.max(max, b.x + b.width); }
  if (min >= max) return { ...flat, sy: p.scaleY, horizon: p.horizon, wide: 1, flat };
  const share = 0.9 - 0.25 * Math.min(1, Math.max(0, (aspect - 1) / 0.6));
  const wide = Math.max(1, Math.min(1.45, share * W / ((max - min) * p.scaleX))), sx = p.scaleX * wide;
  // The houses move a little towards the middle, no further: a town is not a stage.
  const mid = (min + max) / 2, at = W / 2 + (p.offsetX + mid * p.scaleX - W / 2) * (wide > 1.05 ? 0.4 : 1);
  return { sx, sy: p.scaleY, ox: at - mid * sx, horizon: p.horizon, wide, flat };
}

export function planTown(city: City, lens: Lens, aspect: number, units: readonly PlaybackUnit[] = []): Town {
  const [W, H] = pictureSize(aspect), portrait = aspect < 1.24, u = portrait ? 1.22 : 1, rand = mulberry32(`${city.seed}|painted-town`);
  const houses: House[] = [];
  let min = Infinity, max = -Infinity, crest = Infinity, last: Roof | null = null;
  // Far houses first: the near ones are painted over them.
  const order = [...city.buildings].sort((a, b) => Number(a.isDisplay) - Number(b.isDisplay) || a.depth - b.depth);
  for (const b of order) {
    const r = { x: lens.ox + b.x * lens.sx, w: b.width * lens.sx, h: b.height * lens.sy, top: lens.horizon - b.height * lens.sy };
    if (r.w < 3 || r.x + r.w < -W * 0.03 || r.x > W * 1.03) continue;
    if (b.isDisplay) { min = Math.min(min, r.x); max = Math.max(max, r.x + r.w); }
    const kinds: readonly Roof[] = b.isDisplay ? ["mansard", "gable", "mansard", "bell"] : ["gable", "steep", "step", "bell", "steep", "mansard"];
    let roof = kinds[Math.floor(rand() * kinds.length)]!;
    if (roof === last) roof = kinds[(kinds.indexOf(roof) + 1) % kinds.length]!;
    last = roof;
    const rise = b.isDisplay ? Math.min(r.w * 0.36, r.top * 0.3, 84 * u) * (0.8 + rand() * 0.35)
      : Math.min(r.w * (roof === "steep" ? 1.15 : roof === "mansard" ? 0.5 : 0.75), 110 * u) * (0.85 + rand() * 0.3);
    if (b.isDisplay) crest = Math.min(crest, r.top - rise);
    const cw = (b.isDisplay ? 33 : 22) * u, ch = (b.isDisplay ? 46 : 33) * u;
    const cols = Math.max(2, Math.round((r.w - 8 * u) / cw)), rows = Math.max(2, Math.round((r.h - 14 * u) / ch));
    const px = r.w / (cols + 0.25), py = (r.h - 6 * u) / rows;
    const cells: string[][] = Array.from({ length: cols * rows }, () => []);
    for (const w of b.windows) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor((w.x + w.width / 2) / b.width * cols)));
      const l = Math.min(rows - 1, Math.max(0, Math.floor((w.y + w.height / 2) / b.height * rows)));
      cells[l * cols + c]!.push(`${b.id}:${w.row}:${w.col}`);
    }
    const house = houses.length, panes: Pane[] = [];
    cells.forEach((keys, i) => {
      if (!keys.length) return;
      const c = i % cols, l = Math.floor(i / cols);
      // The street floor of a tall house has its own doors and shops.
      if (b.isDisplay && r.top + (l + 0.9) * py > lens.horizon - 58 * u) return;
      // Two or three of the block's cells decide whether its room is lit.
      const few = Array.from({ length: Math.min(keys.length, b.isDisplay ? 2 : 3) }, () => keys[Math.floor(rand() * keys.length)]!);
      panes.push({
        x: r.x + (c + 0.625) * px + (rand() - 0.5) * 2.4 * u, y: r.top + (l + 0.56) * py + (rand() - 0.5) * 2.4 * u,
        w: px * 0.5, h: py * 0.56, keys: few, display: b.isDisplay, house,
      });
    });
    houses.push({ id: b.id, x: r.x, w: r.w, top: r.top, display: b.isDisplay, depth: b.depth, roof, rise, chimney: rand() < 0.7 ? 0.2 + rand() * 0.6 : 0, panes });
  }
  if (min > max) { min = W * 0.3; max = W * 0.7; crest = H * 0.3; }
  const margin = 50 * u, f = lens.flat, skies = units.flatMap((v) => v.firework ? [v.firework.bounds] : []);
  const words = skies.length ? {
    left: f.ox + Math.min(...skies.map((k) => k.minX)) * f.sx, right: f.ox + Math.max(...skies.map((k) => k.maxX)) * f.sx,
    top: lens.horizon - Math.max(...skies.map((k) => k.maxY)) * lens.sy, bottom: lens.horizon - Math.min(...skies.map((k) => k.minY)) * lens.sy,
  } : null;
  return { W, H, u, horizon: lens.horizon, houses, keep: { min: min - margin, max: max + margin }, crest, words, portrait, seed: city.seed };
}

/** The roof's outline from its left eave to its right one, over the wall top. */
export function roofline(h: House): number[] {
  const { x, w, top, rise } = h, at = (u: number, v: number) => [x + w * u, top - rise * v];
  switch (h.roof) {
    case "mansard": return [...at(-0.02, 0), ...at(0.1, 0.72), ...at(0.2, 1), ...at(0.8, 1), ...at(0.9, 0.72), ...at(1.02, 0)];
    case "bell": return [...at(-0.02, 0), ...at(0.1, 0.18), ...at(0.24, 0.32), ...at(0.31, 0.68), ...at(0.4, 0.92), ...at(0.5, 1), ...at(0.6, 0.92), ...at(0.69, 0.68), ...at(0.76, 0.32), ...at(0.9, 0.18), ...at(1.02, 0)];
    case "step": return [...at(0, 0), ...at(0, 0.22), ...at(0.17, 0.22), ...at(0.17, 0.5), ...at(0.33, 0.5), ...at(0.33, 0.78), ...at(0.43, 0.78), ...at(0.43, 1), ...at(0.57, 1), ...at(0.57, 0.78), ...at(0.67, 0.78), ...at(0.67, 0.5), ...at(0.83, 0.5), ...at(0.83, 0.22), ...at(1, 0.22), ...at(1, 0)];
    default: return [...at(-0.05, 0), ...at(0.5, 1), ...at(1.05, 0)];
  }
}
