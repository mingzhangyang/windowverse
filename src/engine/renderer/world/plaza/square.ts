// The square and the avenue behind it: traffic at the foot of the towers,
// street lamps, a few people under umbrellas. All of it lies lower in the
// frame than the lowest line of writing.
import { CAR, DOUBLE, LAMP, LANTERN, partsTo, PAVEMENT, ROW, STREAK, TREE, UMBRELLA, WALKER } from "./parts";

/** x from the middle of the towers, z, units a second, seed. */
const PEOPLE = [
  [-205, 300, 2.2, 1], [-194, 306, 2.2, 2], [176, 196, -2, 3], [-96, 128, 1.7, 4], [212, 470, -1.8, 5], [286, 236, -2.3, 6], [36, 148, 2, 7],
] as const;

/** How far a narrow frame draws the two rows of lanterns in towards the middle. */
export const DRAWN = .59;

/** The lantern on the left that somebody left a red umbrella over. */
const KEPT = 3;

export function addSquare(out: number[], cx: number, plane: number) {
  const part = partsTo(out);
  // The pavement under the towers, and the avenue's far kerb.
  part(cx, -1, plane - 60, 4000, 1, 2 * (plane + 72), PAVEMENT);
  // Two lanes each way. windowInfo: speed, stretch it runs over, start, depth of its lane.
  for (let i = 0; i < 40; i++) {
    const lane = i % 4, east = lane > 1, r = Math.sin(i * 78.233 + 1.7) * 43758.5453, k = r - Math.floor(r);
    const long = k > .86 ? 34 : 17 + 2 * k, high = k > .86 ? 11 : 5.2 + k;
    part(cx, -1, 17 + 12 * lane, long, high, 7, CAR, k, 0, 0, 0, 0, (east ? 1 : -1) * (21 + 9 * k), 1900, 1900 * ((i * .618034) % 1), k);
  }
  for (let i = -9; i <= 9; i++) {
    const x = cx + (i + .5) * 82, way = i & 1 ? 1 : -1;
    part(x - way * 3.4, -.2, 9, .6, 28, .5, LAMP);
    part(x - way * .6, 27.5, 9, 6.2, .6, .5, LAMP);
    part(x + way * 2.1, 26.9, 9.1, 3.2, 1, .7, LAMP, 1);
  }
  // Trees along the kerb, every third in blossom.
  for (let i = -8; i <= 8; i++) {
    const h = 23 + 5 * Math.abs(Math.sin(i * 2.3));
    part(cx + i * 82 + 12 * Math.sin(i * 1.7), -.2, 6, h * 1.15, h, .1, TREE, i + 20, +(i % 3 === 0), 0, 1.3);
  }
  // Two rows of stone lanterns lead across the square, outside the writing
  // and its reflection, with a blossoming tree behind every other one. The
  // last value: 1 for what moves in towards the middle in a narrow frame.
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const z = ROW.from + ROW.step * i, x = cx + s * 345, behind = s < 0 ? Math.max(0, i - KEPT + 1) : 0;
    part(x, -1, z, 4.8, 11.5, 4.8, LANTERN, .85, 0, 0, 0, 0, 0, 0, 0, 1);
    // Each a hair above the one behind it, and the doubles above them all.
    part(x, -.99 + .03 * i, z + 95, 40, .01, 200, STREAK, 0, z, 3.4, .8, behind, 0, 0, 0, 1);
    if (behind === 1) part(x, -1, z + 3.2, 24, 18, .1, UMBRELLA, 0, 0, 0, 0, 0, 0, 0, 0, 1);
    if (i % 2 === 0) part(x + s * 34, -1, z + 6, 42, 38, .1, TREE, i * 2 + s + 40, 1, 0, 1.1, 0, 0, 0, 0, 1);
  }
  for (const [x, z, speed, seed] of PEOPLE) {
    part(cx + x, -1, z, 8, 9.4, .1, WALKER, seed, 0, 0, 0, 0, speed, 1500, 750, x);
    part(cx + x, -.79, z + 34, 8, .01, 68, DOUBLE, seed, z, 0, 0, 0, speed, 1500, 750, x);
  }
}
