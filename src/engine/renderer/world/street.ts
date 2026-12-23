// U26g · Street life and the camera's own bank: cars on the far quay,
// lanterns, balustrade, benches and trees. Materials in streetShaders.ts.
import { mulberry32 } from "../../city/city";

const LEAVES = 8, CAR = 50, LANTERN = 51, IRON = 52;
/** Lantern spacing on the near bank; the paving shader draws a pool under each. */
export const NEAR_SPACING = 58;

/** Two lanes between the quay lamps (at `lampZ`) and the water's edge (z = 0). Each car wraps along its own lane, so
 *  its place depends only on the show clock. */
export function addTraffic(batch: number[], cx: number, lampZ: number, count: number) {
  const rnd = mulberry32("u26g:traffic"), lane = 2600;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1, bus = i % 11 === 5;
    const w = bus ? 17 : 7.5 + 2 * rnd(), h = bus ? 5.4 : 2.7, d = Math.min(2.6, -lampZ * .36);
    const speed = side * (24 + 10 * rnd());
    batch.push(cx, .4 + h / 2, lampZ * (.51 - .23 * side), CAR, w, h, d, 0,
      0, 0, 0, 0, speed, lane, lane * (i + .8 * rnd()) / count, rnd() * .6);
  }
}

export function addPromenade(batch: number[], cx: number, nearZ: number) {
  const rnd = mulberry32("u26g:promenade");
  const box = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value = cx) =>
    batch.push(x, base + h / 2, z, kind, w, h, d, value, 0, 0, 0, 0, 0, 0, 0, 0);
  // Stone kerb, two rails and a baluster line.
  box(cx, 1.6, nearZ, 9000, 1.6, 4, IRON);
  box(cx, 11.2, nearZ, 3600, .9, 1.4, IRON);
  box(cx, 6.4, nearZ, 3600, .35, .5, IRON);
  for (let i = -44; i <= 44; i++) box(cx + (i + .5) * NEAR_SPACING / 4, 3, nearZ, i % 4 ? .5 : 1.3, 8.4, i % 4 ? .5 : 1.3, IRON);
  for (let i = -9; i < 9; i++) {
    const x = cx + (i + .5) * NEAR_SPACING, z = nearZ + 6;
    box(x, 2, z, 2.6, 2.4, 2.6, IRON);
    box(x, 4.4, z, .9, 22, .9, IRON);
    box(x, 26, z, 2.4, .6, 2.4, IRON);
    box(x, 26.6, z, 2.1, 3.7, 2.1, LANTERN, 2);
    box(x, 30.3, z, 3.2, .7, 3.2, IRON);
    box(x, 31, z, 1.1, 1, 1.1, IRON);
  }
  // Trees stand midway between lanterns, never two gaps in a row.
  for (let i = -8; i <= 8; i++) {
    if (((i % 3) + 3) % 3 !== 1) continue;
    const x = cx + i * NEAR_SPACING + 5 * (rnd() - .5), z = nearZ + 15;
    box(x, 2, z, 1.5, 12, 1.5, IRON);
    // A broad, uneven crown: small clumps spread wide, the largest inside.
    for (let k = 0; k < 11; k++) {
      const turn = 2.4 * k + rnd(), out = 2.9 * Math.sqrt(k), size = 13 - .55 * k + 3 * rnd();
      box(x + 1.1 * out * Math.cos(turn), 20 + .46 * out * Math.sin(turn) - size * .4, z + .7 * k,
        size * 1.25, size, .6, LEAVES, 1 + 9 * rnd());
    }
    box(x + NEAR_SPACING, 5, nearZ + 21, 15, .8, 4, IRON);
    box(x + NEAR_SPACING, 7.4, nearZ + 19.2, 15, 3, .5, IRON);
    for (const s of [-6, 6]) box(x + NEAR_SPACING + s, 2, nearZ + 21, .7, 3, 3.6, IRON);
  }
}

/** Red obstruction lights on the tallest roofs. */
export function addBeacons(batch: number[], tops: readonly { x: number; y: number; z: number }[]) {
  for (const { x, y, z } of [...tops].sort((a, b) => b.y - a.y).slice(0, 2)) {
    batch.push(x, y + 1, z, 26, 1.7, 2, 1.7, -1, 0, 0, 0, 0, 0, 0, 0, 0);
  }
}
