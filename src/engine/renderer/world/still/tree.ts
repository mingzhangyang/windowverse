// The one tree of 静夜留白: bare, broad, a little bent by the wind off the
// lake. Every limb is one instance from a to b, thinner at its end.
import { BRANCH } from "./parts";

type Point = readonly [x: number, y: number, z: number];

/** A number 0–1 that depends on the place in the tree alone. */
const chance = (i: number) => { const r = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; return r - Math.floor(r); };

/** Grows a tree of about `size` units from its foot. `out` takes instances of `stride` 16. */
export function addTree(out: number[], foot: Point, size: number) {
  let n = 0;
  const limb = (a: Point, b: Point, r0: number, r1: number) =>
    out.push(...a, BRANCH, b[0] - a[0], b[1] - a[1], b[2] - a[2], r0, r1, 0, 0, 0, 0, 0, 0, 0);
  // lean: angle from upright in the picture; deep: the same towards the eye.
  function grow(from: Point, lean: number, deep: number, long: number, r: number, level: number) {
    const id = ++n, bends = level > 2 ? 3 : 2;
    let at = from, w = r;
    // Old wood is never straight, and all of it reaches up again in the end.
    for (let i = 0; i < bends; i++) {
      lean += (chance(id * 7 + i) - .5) * .42 - lean * .05; deep += (chance(id * 11 + i) - .5) * .3;
      const step = long / bends * (.8 + .4 * chance(id * 3 + i)), to: Point = [at[0] + Math.sin(lean) * step, at[1] + Math.cos(lean) * Math.cos(deep) * step, at[2] + Math.sin(deep) * step * .5];
      const thin = level ? .9 : .5;
      limb(at, to, w, w * thin);
      // A few short twigs along the way.
      if (level > 0 && level < 4 && chance(id * 23 + i) > .45) {
        const s = chance(id * 29 + i) < .5 ? -1 : 1, t = lean + s * (.55 + .4 * chance(id * 31 + i)), far = long * (.3 + .3 * chance(id * 37 + i));
        limb(to, [to[0] + Math.sin(t) * far, to[1] + Math.cos(t) * far, to[2]], w * .42, w * .16);
      }
      at = to; w *= thin;
    }
    if (level === 0) return;
    const turn = chance(id * 5) < .5 ? 1 : -1, first = level > 6;
    for (let i = 0; i < 2; i++) {
      const k = chance(id * 13 + i);
      // Some arms broke off long ago.
      if (i && level < 5 && k < .2) continue;
      // One arm carries on, the other leaves it at a wider angle.
      const open = first ? (i ? .62 : -.5) : i ? turn * (.42 + .42 * k) : -turn * (.08 + .22 * k);
      grow(at, lean + open, deep * .8 + (k - .5) * .9, long * (i ? .66 + .2 * k : .76 + .14 * k), w * (i ? .66 : .8), level - 1);
    }
  }
  grow(foot, -.05, 0, size * .2, size * .024, 7);
}
