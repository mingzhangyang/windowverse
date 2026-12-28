import { BUOY, CABIN, GLASS, HULL, IRON, LAMP, NET, STAY, VENT, type Part } from "./parts";

/** Rods rotated in the XY plane. A stay can be vertical, unlike a pitched slab. */
function rods(part: Part, x: number, y: number, z: number) {
  return (a: number, b: number, c: number, d: number, width: number, depth = 0) => {
    const length = Math.hypot(c - a, d - b);
    part(x + (a + c) / 2, y + (b + d - width) / 2, z + depth, length, width, width, STAY, 0, (c - a) / length, (d - b) / length);
  };
}

export function addCrane(part: Part, x: number, y: number, z: number) {
  const rod = rods(part, x, y, z);
  part(x, y - 16, z, 15, 32, 16, IRON);
  part(x, y + 15, z, 50, 3, 22, IRON);
  part(x - 4, y + 18, z, 32, 15, 16, IRON);
  part(x, y + 22, z + 8, 18, 9, 1, GLASS);
  part(x - 4, y + 33, z, 35, 2, 19, IRON);
  // A-frame, two chords, triangulated web, hoist and suspended hook.
  rod(-16, 34, 1, 57, 2);
  rod(1, 57, 15, 32, 2);
  rod(1, 57, 72, 96, 1.4);
  rod(-17, 34, 72, 96, .9);
  for (const depth of [-6, 6]) {
    rod(8, 34, 72, 96, 2, depth);
    rod(22, 23, 75, 93, 2, depth);
    for (let i = 0; i < 12; i++) {
      const point = (j: number) => j % 2 ? [22 + j * 53 / 12, 23 + j * 70 / 12] as const : [8 + j * 64 / 12, 34 + j * 62 / 12] as const;
      const [a, b] = point(i), [c, d] = point(i + 1);
      rod(a, b, c, d, 1.2, depth);
    }
  }
  for (const dx of [72, 75]) rod(dx, 94, dx, 36, .8);
  part(x + 73, y + 29, z, 7, 8, 6, IRON, 0, .3);
  rod(73, 29, 73, 24, 1.6);
  rod(73, 24, 76, 21, 1.6);
  rod(76, 21, 79, 25, 1.6);
}

/** Top of the hull along its length: a low waist that sweeps up to the bow. */
const sheer = (u: number) => 6.5 + .0021 * Math.max(0, u + 6) ** 2 + .0011 * Math.max(0, -u - 18) ** 2;
/** Half the beam, as a share of the widest. */
const beam = (u: number) => u < 10 ? 1 - .00007 * (u - 10) ** 2 : Math.max(.06, 1 - .00041 * (u - 10) ** 2);

/** Moored on the near side of the channel. The whole assembly, including
 *  its rigging, follows one small heave in the vertex shader. */
export function addTrawler(part: Part, x: number, z: number) {
  const rod = rods(part, x, 0, z);
  // Eleven frames of plating. Each takes the height and width of its two ends.
  const from = -50, step = 10, frames = 11;
  for (let i = 0; i < frames; i++) {
    const u = from + i * step, v = u + step, low = Math.min(sheer(u), sheer(v));
    part(x + u + step / 2, -12, z, step, 12 + low, 27, HULL, i === frames - 1 ? 1 : 0, sheer(u) - low, sheer(v) - low, beam(u), beam(v));
  }
  // Rail on stanchions, broken by the net's opening at the waist.
  for (let u = -48; u < 56; u += 8) {
    const depth = 12.6 * beam(u);
    if (u > -14 && u < -2) continue;
    rod(u, sheer(u), u, sheer(u) + 6.5, .6, depth);
    if (u < 54 && u !== -16) for (const y of [3.4, 6.5]) rod(u, sheer(u) + y, u + 8, sheer(u + 8) + y, .5, depth);
  }
  for (const [u, r] of [[-15, 5.6], [13, 5.8]] as const) {
    part(x + u, -2.6, z + 15, r, r * 1.15, r, BUOY);
    rod(u, 3, u, 7, .4, 14);
  }
  // Wheelhouse: cream paint, four windows and a rusty roof with its gear.
  part(x + 16, 5, z, 27, 18, 18, CABIN);
  part(x + 16, 14.5, z + 8.7, 23, 6, 1, GLASS, 1);
  part(x + 16, 23, z, 31, 1.5, 21, HULL, 2, 0, 0, 1, 1);
  part(x + 5, 24, z, 4, 9, 4, VENT);
  part(x + 12, 24.4, z + 2, 7, 4.4, 5, BUOY, 1);
  for (const u of [3, 13, 23, 30]) rod(u, 24, u, 29, .5, 8);
  rod(3, 29, 30, 29, .5, 8);
  rod(28, 24, 28, 39, 1);
  part(x + 28, 37.5, z, 2.7, 3, 3, LAMP, 4);
  // Winch and a heap of green net on the working deck.
  part(x - 37, 6, z + 5, 9, 8, 8, IRON);
  part(x - 37, 6.6, z + 9.6, 8, 8, 1, BUOY, 2);
  part(x - 21, 2, z + 2, 25, 17, 19, NET, 3);
  part(x - 30, 3, z + 5, 15, 9, 12, NET, 8);
  // Mast, derrick, stern gantry, shrouds and a pair of crossbars.
  rod(-3, 7, -4, 74, 2);
  rod(-11, 62, 5, 62, 1);
  rod(-8, 69, 1, 69, .8);
  rod(-3, 22, -36, 36, 2.2);
  for (const d of [-7, 8]) rod(-46, 7, -42, 37, 1.5, d);
  rod(-43, 36.5, -34, 36.5, 1.6);
  rod(-36, 36, -4, 66, .5);
  rod(-42, 37, -5, 70, .45);
  rod(-36, 36, -38, 14, .5);
  rod(-36, 36, -30, 12, .5);
  rod(-4, 61, -26, 9, .5);
  rod(-4, 61, 2, 24, .45);
  rod(-4, 71, 58, 15, .5);
  rod(-4, 71, 28, 39, .45);
  part(x - 36, 33.6, z + 2, 3, 2.6, 2, LAMP, 4);
}
