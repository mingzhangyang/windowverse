// The camera's own bank: a paved terrace with an iron balustrade, two
// lanterns on stone pillars, a bench and flowers. All of it lies lower in the
// frame than the far quay, so it never reaches the writing.
import { nearBankZ } from "../world";
import { BENCH, FLOWERS, LANTERN, partsTo, PAVING, PILLAR, RAILING } from "./parts";

/** Half the width of the terrace that a landscape frame shows. */
export const TERRACE = 250;
/** The terrace lies a few steps above the far quay. */
const FLOOR = 5;

export function addTerrace(out: number[], cx: number) {
  const z = nearBankZ, all = partsTo(out);
  // The last value: 1 for what moves in towards the bench in a narrow frame.
  const part = (x: number, base: number, depth: number, w: number, h: number, d: number, kind: number, value = 0, a = 0) =>
    all(cx + x, base, z + depth, w, h, d, kind, value, a, 0, 0, 0, 0, 0, 0, 1);
  all(cx, FLOOR - 16, z + 600, 9000, 16, 1200, PAVING);
  all(cx, FLOOR, z + 3, 9000, 26, .1, RAILING);
  // Its rails, and the slats of the bench below, are boxes: a long edge that
  // the shader cuts out would jump from one row of pixels to the next.
  for (const [y, h] of [[1.1 + 22.8, 2], [20.27, .91], [2.14, 1.18]] as const) all(cx, FLOOR + y, z + 3, 9000, h, .2, RAILING, 1);
  all(cx, FLOOR - .4, z + 2, 9000, 1.5, 5, PILLAR, 1);
  for (const s of [-1, 1]) {
    const x = s * 134, y = FLOOR;
    part(x, y, 4, 19, 4, 19, PILLAR, .9); part(x, y + 4, 4, 16, 19.6, 16, PILLAR, 1); part(x, y + 23.6, 4, 18, 1.4, 18, PILLAR, 1.1); part(x, y + 25, 4, 20, 2, 20, PILLAR, 1.2);
    part(x, y + 27, 4, 14.4, 29, .1, LANTERN);
    // Roses on the balustrade, hydrangeas before them in the corners.
    part(x - s * 23, y + 3, 8, 34, 30, .1, FLOWERS, 0, 3 + s);
    part(s * 198, y + 5, 10, 52, 30, .1, FLOWERS, 0, 9 + s);
    part(s * 229, y + 8, 14, 50, 42, .1, FLOWERS, 0, 21 + s);
    part(s * 204, y - 9, 26, 46, 32, .1, FLOWERS, 1, 5 + s);
    part(s * 232, y - 6, 23, 48, 36, .1, FLOWERS, 1, 13 + s);
  }
  // Room above the rail for the scarf that hangs on it.
  part(-8, FLOOR - 1, 13, 76, 33, .1, BENCH);
  for (const [y, h] of [[27.27, 2.87], [23.8, 2.78], [20.28, 2.78], [16.76, 2.78], [12.31, 2.04], [10.65, 1.3]] as const) part(-8, FLOOR - 1 + y, 12.8, 72.2, h, .2, BENCH, 1);
}
