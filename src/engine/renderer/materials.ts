// U12 · Facade grain. A small, seamlessly tileable texture per material,
// generated in code once per (seed, frame height) and baked into the
// structure cache as a repeating pattern — zero per-frame cost.
//
// Each texel is a *signed* overlay: white with alpha (lighten) or black with
// alpha (darken), so one source-over fill both mottles and shades. Values
// are pure functions of (seed, material, size, texel): no Math.random, so
// the same seed and size always give the same pixels (frame export, posters
// and recordings stay exact).
import { hashSeed } from "../city/city";

export type MaterialKind = "glass" | "metal" | "concrete";

/** Integer hash → [0, 1). Fast, stateless, platform-independent. */
function h01(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c ^ 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Periodic value noise: `cx` × `cy` lattice cells wrap around the tile, so
 *  the tile repeats without seams. Returns [0, 1). */
function valueNoise(u: number, v: number, cx: number, cy: number, seed: number): number {
  const x = u * cx;
  const y = v * cy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const xa = ((x0 % cx) + cx) % cx;
  const ya = ((y0 % cy) + cy) % cy;
  const xb = (xa + 1) % cx;
  const yb = (ya + 1) % cy;
  const a = h01(seed, xa, ya);
  const b = h01(seed, xb, ya);
  const c = h01(seed, xa, yb);
  const d = h01(seed, xb, yb);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Overlay strength per material (alpha of the strongest texel, light side;
 *  the dark side is scaled by DARK_GAIN because dark facades barely show
 *  black at low alpha). Exported so tests can reason about the bounds. */
export const GRAIN_STRENGTH: Record<MaterialKind, number> = {
  concrete: 0.085,
  metal: 0.06,
  glass: 0.055,
};
export const DARK_GAIN = 2.2;

/** Signed grain value in [-1, 1] for one texel of a `size`×`size` tile. */
export function grainValue(kind: MaterialKind, seed: number, size: number, x: number, y: number): number {
  return grainAt(kind, grainSeed(kind, seed), size, x, y);
}

function grainSeed(kind: MaterialKind, seed: number): number {
  return hashSeed(`${seed}|grain|${kind}`);
}

function grainAt(kind: MaterialKind, s: number, size: number, x: number, y: number): number {
  const u = x / size;
  const v = y / size;
  // Facade clarity: per-texel speckle is kept faint. Magnified on a 2x
  // stage it read as sandpaper / a dirty screen; the texture's character
  // now comes from the large mottling, stains and the wall's structure.
  const fine = h01(s, x, y) * 2 - 1; // per-texel speckle
  if (kind === "concrete") {
    // Mottled patches (two octaves) + speckle + sparse vertical weather
    // stains running down from a seeded subset of columns.
    const blot = valueNoise(u, v, 6, 6, s) * 0.62 + valueNoise(u, v, 14, 14, s + 1) * 0.38;
    // Stains fade in and out across their column (sin² profile) instead of
    // starting at a hard column edge, which read as printed stripes.
    const cx = u * 24;
    const col = Math.floor(cx);
    const stainOn = h01(s + 2, col, 0) > 0.78;
    const across = Math.sin(Math.PI * (cx - col)) ** 2;
    const stain = stainOn ? -0.5 * across * smooth(valueNoise(u, v, 24, 3, s + 3)) : 0;
    return clamp((blot - 0.5) * 1.8 + fine * 0.12 + stain);
  }
  if (kind === "glass") {
    // Tall reflection patches (stretched noise) — panes catch the sky
    // unevenly — plus a faint diagonal ripple and fine speckle.
    const patch = valueNoise(u, v, 10, 3, s) - 0.5;
    const ripple = Math.sin((u * 3 + v) * Math.PI * 2 * 4 + valueNoise(u, v, 4, 4, s + 1) * 6) * 0.18;
    return clamp(patch * 1.6 + ripple + fine * 0.06);
  }
  // metal: horizontally brushed — per-row streaks whose strength wanders
  // slowly along x — plus soft panel blotches.
  const row = h01(s, 0, y) * 2 - 1;
  const wander = valueNoise(u, v, 3, 12, s + 1);
  const panel = valueNoise(u, v, 4, 8, s + 2) - 0.5;
  return clamp(row * (0.08 + 0.16 * wander) + panel * 1.2 + fine * 0.06);
}

function clamp(n: number): number {
  return n < -1 ? -1 : n > 1 ? 1 : n;
}

/** Tile edge in pixels for a frame of height H: the texture's features
 *  scale with the frame (patches ≈ 2% of H), bounded for memory. */
export function grainTileSize(H: number): number {
  return Math.max(48, Math.min(384, Math.round(H * 0.3)));
}

/** RGBA bytes for one tile (premultiplication is left to the canvas). */
export function grainTilePixels(kind: MaterialKind, seed: number, size: number, strength = 1): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const amp = GRAIN_STRENGTH[kind] * strength;
  const s = grainSeed(kind, seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const g = grainAt(kind, s, size, x, y);
      const i = (y * size + x) * 4;
      const c = g >= 0 ? 255 : 0;
      out[i] = c;
      out[i + 1] = c;
      out[i + 2] = c;
      out[i + 3] = Math.round(Math.min(1, Math.abs(g) * amp * (g >= 0 ? 1 : DARK_GAIN)) * 255);
    }
  }
  return out;
}
