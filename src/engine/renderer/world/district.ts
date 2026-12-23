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
  // the view (beyond row 20 extinction reaches 88%).
  const last = quarter === "docks" ? 9 : quarter === "gabled" ? 18 : 20;
  const nearRows = quarter === "docks" ? 3 : quarter === "gabled" ? 5 : 4;
  const midRows = quarter === "docks" ? 6 : quarter === "gabled" ? 10 : 11;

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

  function clusterPeak(x: number, z: number): number {
    let peak = 0;
    for (const [u, at, reach, rise] of CLUSTERS) {
      const dx = (x - left - u * width) / reach, dz = (z - at) / reach;
      peak += rise * Math.exp(-dx * dx - dz * dz);
    }
    return peak;
  }

  function height(x: number, z: number): number {
    if (quarter === "docks") return 30 + 62 * rnd() ** 1.5;
    if (quarter === "gabled") return 44 + 62 * rnd() ** 1.4;
    const peak = clusterPeak(x, z);
    const lone = rnd() > .93 ? 90 * rnd() : 0;
    return 34 + 52 * rnd() + peak * (.3 + .8 * rnd()) + lone;
  }

  // Detail tier: 0 near foreground, 1 mid skyline/clusters, 2 far haze.
  function building(x: number, z: number, w: number, d: number, tier: 0 | 1 | 2) {
    // Trim coarser lots slightly inside their parcel so mid/far blocks read as
    // varied buildings rather than uniform full-block cubes (always inside kerb).
    if (tier >= 1) {
      const sw = tier === 2 ? .68 + .26 * rnd() : .76 + .22 * rnd();
      const sd = tier === 2 ? .68 + .26 * rnd() : .76 + .22 * rnd();
      const nw = w * sw, nd = d * sd;
      x += (w - nw) * (rnd() - .5);
      z += (d - nd) * (rnd() - .5);
      w = nw; d = nd;
    }
    const h = Math.min(height(x, z), ceiling(x, z) * (.86 + .14 * rnd()));
    const seed = rnd(), lit = .25 + .6 * rnd() * rnd() + (h > 130 ? .12 : 0);
    if (!high) {
      box(x, 0, z, w, h, d, lit, 0, seed);
      if (quarter === "gabled") {
        // Cap gable rise so coarser far blocks keep town-house roof scale.
        const rise = Math.min(18, .3 * Math.min(w, d)) + 4.5 * seed;
        const along = w > d;
        batch.push(x, h + rise / 2, z, SNOW, w + 1.5, rise, d + 1.5, 0, along ? .25 : 1, along ? 1 : .25, 0, 0, 0, 0, 0, 0);
      } else if (tier === 0 && seed > .65) {
        box(x + w * .1, h, z, w * .5, 7, d * .5, 0, 0, seed);
      }
      return;
    }
    const tall = h > 105, form = rnd();
    // Skip bright crown floodlights on coarse horizon slabs so far blocks stay soft.
    const crown = tier < 2 && tall && rnd() > .45 ? .35 + .65 * rnd() : 0;
    if (tier === 2 || !tall) {
      box(x, 0, z, w, h, d, lit, crown, seed);
      if (tier === 0 && seed > .75) box(x + w * (.1 - .2 * seed), h, z, w * .42, 5 + 5 * seed, d * .5, 0, 0, seed);
      return;
    }
    // Keep tall towers slender even when standing on a wider mid-tier lot.
    if (tier === 1) {
      const cap = 56 + 18 * seed;
      w = Math.min(w, cap); d = Math.min(d, cap);
    }
    if (tier === 0 && form < .5) {
      // A tower standing on a wider podium (street level is only seen close up).
      const base = 16 + 14 * rnd(), k = .58 + .16 * rnd();
      box(x, 0, z, w, base, d, .8, 0, seed);
      box(x, base, z, w * k, h - base, d * k, lit, crown, seed);
      if (seed > .65) box(x, h, z, w * k * .55, 6 + 6 * seed, d * k * .55, 0, 0, seed);
    } else {
      // Stepped tower: keeps cluster silhouettes crisp without redundant mid/far plant boxes.
      const steps = h > (tier === 0 ? 160 : 185) ? 3 : 2;
      let base = 0;
      for (let i = 0; i < steps; i++) {
        const top = i === steps - 1 ? h : h * (i === 0 ? .55 + .16 * rnd() : .82 + .08 * rnd());
        const k = 1 - .22 * i;
        box(x, base, z, w * k, top - base, d * k, lit, i === steps - 1 ? crown : 0, seed);
        base = top;
      }
      if (tier === 0 && seed > .55) box(x, h, z, w * .24, 5 + 5 * seed, d * .24, 0, 0, seed);
    }
    if (h > 185 && seed > .62) {
      const mast = 22 + 26 * rnd();
      box(x, h, z, 1.6, mast, 1.6, 0, 0, seed);
      batch.push(x, h + mast + 1, z, LAMP, 2.4, 2.4, 2.4, -1, 0, 0, 0, 0, 0, 0, 0, 0);
    }
  }

  /** Split a block into 1 (far), 2 (mid) or 3–4 (near / cluster) building lots. */
  function divide(x: number, z: number, w: number, d: number, splits: number, tier: 0 | 1 | 2) {
    if (splits <= 0) {
      building(x, z, w - 5, d - 5, tier);
      return;
    }
    const cut = .38 + .24 * rnd();
    const alongX = Math.abs(w - d) < 12 ? rnd() < .5 : w > d;
    const next = splits === 2 && rnd() < .35 ? 0 : splits - 1;
    if (alongX) {
      divide(x - w * (1 - cut) / 2, z, w * cut, d, splits - 1, tier);
      divide(x + w * cut / 2, z, w * (1 - cut), d, next, tier);
    } else {
      divide(x, z - d * (1 - cut) / 2, w, d * cut, splits - 1, tier);
      divide(x, z + d * cut / 2, w, d * (1 - cut), next, tier);
    }
  }

  // Waterfront on both sides of the blueprint skyline, in line with it.
  // The aerial shot starts yawed −0.5 rad (looking left) and ends at +0.2 rad (right).
  for (const [side, span] of [[-1, 2300], [1, 1200]] as const) {
    let x = side < 0 ? left - 26 : right + 26;
    while (Math.abs(x - cx) < span) {
      const w = 36 + 34 * rnd();
      const dist = Math.abs(x - cx);
      building(x + side * w / 2, -33, w, 30, dist < 1050 ? 0 : dist < 1550 ? 1 : 2);
      x += side * (w + 5 + 13 * rnd());
    }
  }
  // Nearest rows first: the depth test then rejects most of what follows.
  for (let row = 1; row <= last; row++) {
    const z = -row * BLOCK_Z;
    // Asymmetric frustum coverage: aerial starts at yaw −0.5 (left), ends at +0.2 (right).
    const reachLeft = (quarter === "docks" ? 2200 : 2350) + .85 * -z, reachRight = 1100 + .85 * -z;
    for (let i = Math.ceil((cx - reachLeft) / BLOCK_X); i * BLOCK_X < cx + reachRight; i++) {
      const x = i * BLOCK_X, lateral = Math.abs(x - cx);
      // Leave the blueprint's own ground free.
      if (z + LOT_Z / 2 > back - 14 && x + LOT_X / 2 > left - 14 && x - LOT_X / 2 < right + 14) continue;
      if (rnd() < .035) continue; // a square or a park
      const inNear = row <= nearRows && lateral < 1250 + .4 * -z;
      const inMid = !inNear && row <= midRows && lateral < 1500 + .6 * -z;
      const tier: 0 | 1 | 2 = inNear ? 0 : inMid ? 1 : 2;
      // Give high-rise cluster peaks in the midground full parcel density so
      // skyline silhouettes (e.g. oblique/front clusters) stay slender and tall.
      const cluster = high && inMid && clusterPeak(x, z) > 95;
      divide(x, z, LOT_X, LOT_Z, cluster ? 2 : 2 - tier, tier);
    }
  }
}
