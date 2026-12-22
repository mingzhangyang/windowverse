// U26h · The city behind the blueprint skyline. Blocks sit on the street grid
// that streetShaders.ts draws; each is divided into lots, and each lot gets
// a building: a slab, a tower on a podium, or stepped volumes with plant and
// a mast. Heights follow a few high-rise clusters, so the background has a
// skyline of its own instead of a row of equal boxes.
//
// Kind 5 reads `grid` as (bay width, share of lit rooms, crown light, seed).
import { mulberry32 } from "../../city/city";

const TOWER = 5, SNOW = 14, LAMP = 26;
/** Street grid: roads are centred half a block off these multiples. */
export const BLOCK_X = 126, BLOCK_Z = 120;
/** Kerb to kerb: what a block leaves for buildings. */
const LOT_X = 102, LOT_Z = 96;

export type Quarter = "highrise" | "gabled" | "docks";

export interface DistrictPlan {
  quarter: Quarter;
  /** Blueprint skyline: world x range, and its deepest rear wall. */
  left: number; right: number; back: number;
  /** Message towers: nothing behind them may rise into their silhouette. */
  textLeft: number; textRight: number; textTop: number;
}

/** High-rise clusters: x as a fraction of the blueprint skyline, z, reach
 *  and the height they add. Taller to the sides, so the letter stays the
 *  tallest thing near the middle of the frame. */
const CLUSTERS = [
  [1.02, -620, 210, 190], [-.12, -760, 230, 200], [1.42, -1150, 330, 270],
  [-.55, -1250, 360, 250], [.5, -1900, 480, 170], [1.9, -520, 260, 120], [-.9, -560, 260, 130],
] as const;

export function addDistrict(batch: number[], plan: DistrictPlan): void {
  const { quarter, left, right, back } = plan;
  const rnd = mulberry32("u26h:district");
  const width = right - left, high = quarter === "highrise";
  const cx = (left + right) / 2;
  // The docks end at the headlands (harbor.ts); elsewhere the haze closes
  // the view. Beyond `coarse` a block is one or two plain volumes.
  const last = quarter === "docks" ? 9 : quarter === "gabled" ? 20 : 28, coarse = 13;

  function box(x: number, base: number, z: number, w: number, h: number, d: number,
    lit: number, crown: number, seed: number) {
    batch.push(x, base + h / 2, z, TOWER, w, h, d, seed, 4.6 + 2.6 * seed, lit, crown, seed, 0, 0, 0, 0);
  }

  /** Tallest a building may be at (x, z) before the camera sees it above
   *  about half of the message towers' height (camera.ts: eye 120 up, 1160 away). */
  function ceiling(x: number, z: number): number {
    const k = (1160 - z) / 1160, seen = cx + (x - cx) / k;
    const inside = seen > plan.textLeft - 90 && seen < plan.textRight + 90;
    return 120 + ((inside ? .55 : .7) * plan.textTop - 120) * k;
  }

  function height(x: number, z: number): number {
    if (quarter === "docks") return 30 + 62 * rnd() ** 1.5;
    if (quarter === "gabled") return 44 + 62 * rnd() ** 1.4;
    let peak = 0;
    for (const [u, at, reach, rise] of CLUSTERS) {
      const dx = (x - left - u * width) / reach, dz = (z - at) / reach;
      peak += rise * Math.exp(-dx * dx - dz * dz);
    }
    const lone = rnd() > .93 ? 90 * rnd() : 0;
    return 34 + 52 * rnd() + peak * (.3 + .8 * rnd()) + lone;
  }

  function building(x: number, z: number, w: number, d: number, far: boolean) {
    const h = Math.min(height(x, z), ceiling(x, z) * (.86 + .14 * rnd()));
    const seed = rnd(), lit = .25 + .6 * rnd() * rnd() + (h > 130 ? .12 : 0);
    if (!high) {
      box(x, 0, z, w, h, d, lit, 0, seed);
      if (far && quarter === "docks") return;
      const rise = (quarter === "gabled" ? .3 : .2) * Math.min(w, d) + 5 * seed;
      // A pitched slab: snow in winter, dark slate over the docks.
      if (quarter === "gabled") {
        const along = w > d;
        batch.push(x, h + rise / 2, z, SNOW, w + 1.5, rise, d + 1.5, 0, along ? .25 : 1, along ? 1 : .25, 0, 0, 0, 0, 0, 0);
      } else if (seed > .55) box(x + w * .1, h, z, w * .5, 7, d * .5, 0, 0, seed);
      return;
    }
    const tall = h > 105, form = rnd();
    const crown = tall && rnd() > .45 ? .35 + .65 * rnd() : 0;
    if (far || !tall && form < .5) {
      box(x, 0, z, w, h, d, lit, crown, seed);
      if (!far) box(x + w * (.1 - .2 * seed), h, z, w * .42, 5 + 5 * seed, d * .5, 0, 0, seed);
      return;
    }
    if (form < .55) {
      // A tower standing on a wider podium.
      const base = 16 + 14 * rnd(), k = .56 + .16 * rnd();
      box(x, 0, z, w, base, d, .8, 0, seed);
      box(x, base, z, w * k, h - base, d * k, lit, crown, seed);
      box(x, h, z, w * k * .6, 6 + 6 * seed, d * k * .6, 0, 0, seed);
    } else {
      // Two or three setbacks.
      const steps = h > 150 ? 3 : 2;
      let base = 0;
      for (let i = 0; i < steps; i++) {
        const top = i === steps - 1 ? h : h * (i === 0 ? .55 + .16 * rnd() : .82 + .08 * rnd());
        const k = 1 - .2 * i;
        box(x, base, z, w * k, top - base, d * k, lit, i === steps - 1 ? crown : 0, seed);
        base = top;
      }
      box(x, h, z, w * .24, 5 + 5 * seed, d * .24, 0, 0, seed);
    }
    if (h > 185 && seed > .62) {
      const mast = 22 + 26 * rnd();
      box(x, h, z, 1.6, mast, 1.6, 0, 0, seed);
      batch.push(x, h + mast + 1, z, LAMP, 2.4, 2.4, 2.4, -1, 0, 0, 0, 0, 0, 0, 0, 0);
    }
  }

  /** Halve a lot across its longer side until buildings are a natural size. */
  function divide(x: number, z: number, w: number, d: number, limit: number, far: boolean) {
    if (Math.max(w, d) <= limit) {
      building(x, z, w - 5, d - 5, far);
      return;
    }
    const cut = .38 + .24 * rnd();
    if (w >= d) {
      divide(x - w * (1 - cut) / 2, z, w * cut, d, limit, far);
      divide(x + w * cut / 2, z, w * (1 - cut), d, limit, far);
    } else {
      divide(x, z - d * (1 - cut) / 2, w, d * cut, limit, far);
      divide(x, z + d * cut / 2, w, d * (1 - cut), limit, far);
    }
  }

  // Waterfront on both sides of the blueprint skyline, in line with it.
  for (const side of [-1, 1]) {
    let x = side < 0 ? left - 26 : right + 26;
    while (Math.abs(x - cx) < 2700) {
      const w = 36 + 34 * rnd();
      building(x + side * w / 2, -33, w, 30, Math.abs(x - cx) > 1500);
      x += side * (w + 5 + 13 * rnd());
    }
  }
  // Nearest rows first: the depth test then rejects most of what follows.
  for (let row = 1; row <= last; row++) {
    const z = -row * BLOCK_Z;
    // Wide enough for the aerial shot, which looks half a radian aside.
    const reach = 2500 + .8 * -z;
    for (let i = Math.ceil((cx - reach) / BLOCK_X); i * BLOCK_X < cx + reach; i++) {
      const x = i * BLOCK_X, far = row > coarse || Math.abs(x - cx) > 1150 - .7 * z;
      // Leave the blueprint's own ground free.
      if (z + LOT_Z / 2 > back - 14 && x + LOT_X / 2 > left - 14 && x - LOT_X / 2 < right + 14) continue;
      if (rnd() < .035) continue; // a square or a park
      divide(x, z, LOT_X, LOT_Z, far ? 110 : 44 + 26 * rnd(), far);
    }
  }
}
