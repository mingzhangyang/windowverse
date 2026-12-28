import { CABIN, CRATE, GLASS, HULL, IRON, LAMP, STAY, TYRE, VENT, type Part } from "./parts";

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

/** Moored on the near side of the channel. The whole assembly, including
 *  its rigging, follows one small heave in the vertex shader. */
export function addTrawler(part: Part, x: number, z: number) {
  const rod = rods(part, x, 0, z);
  part(x, -12, z, 96, 20, 26, HULL, 0, -.19, 4, .024);
  part(x + 4, 7, z, 116, 2, 28, IRON, 1, 0, 0, .024);
  part(x + 4, 8, z, 114, 1, 27, CABIN, 0, 0, 0, .024);
  for (let j = -5; j <= 6; j++) {
    const u = j * 10;
    rod(u, 8 + .024 * u, u, 15 + .024 * u, .7, 13);
    if (j < 6) rod(u, 15 + .024 * u, u + 10, 15 + .024 * (u + 10), .7, 13);
  }
  for (const u of [-34, -9, 25, 45]) part(x + u, 1 + .024 * u, z + 14, 6, 7, 2, TYRE, u === -9 ? 1 : 0);
  // Wheelhouse and exhaust.
  part(x + 14, 8, z, 32, 17, 19, CABIN);
  part(x + 14, 16, z + 9.6, 28, 7, 1, GLASS, 1);
  part(x + 14, 25, z, 36, 1.6, 22, IRON, 1);
  part(x + 5, 26, z, 4, 9, 4, VENT);
  part(x + 13, 26, z, 5, 4, 4, CABIN);
  rod(25, 26, 25, 38, 1.2);
  part(x + 25, 37, z, 2.7, 3, 3, LAMP, 4);
  part(x - 28, 8, z, 22, 7, 15, CRATE);
  // Derrick, forestay, shrouds and a pair of crossbars.
  rod(-6, 8, -11, 73, 1.8);
  rod(-17, 59, -4, 59, 1);
  rod(-14, 68, -8, 68, 1);
  rod(-6, 21, -44, 34, 2.5);
  rod(-44, 34, -11, 65, .55);
  rod(-44, 34, -47, 10, .65);
  rod(-10, 58, -35, 9, .55);
  rod(-11, 70, 60, 16, .6);
  rod(-11, 70, 23, 26, .55);
  part(x - 43, 32, z + 2, 3, 2.4, 2, LAMP, 4);
}
