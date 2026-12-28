// The rest of 雪岸夜车 for the snowbound preview: the houses on both sides of
// the message towers, the clock tower, trees, the quay and its lamps.
import { mulberry32 } from "../../../city/city";
import type { Facade } from "../world";

const LIGHT = 4, SLATE = 13, SNOW = 14, METAL = 15;
export const BRICK = 60, STONE = 61, BASE = 62, DORMER = 63, HOUSE = 64, CLOCK = 65, BRANCH = 66, QUAY = 67, CROWN = 68, COACH = 69, BANK = 70;

/** Quay lamps stand between the towers, one tower apart. The shaders light
 *  the snow, the walls and the river from the same places. */
export const LAMP_PITCH = 152.5, LAMP_PHASE = 649, LAMP_HEIGHT = 36;

export type Part = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value?: number, taperX?: number, taperZ?: number, a?: number, b?: number, ride?: number) => void;
export const partsTo = (out: number[]): Part => (x, base, z, w, h, d, kind, value = 0, taperX = 0, taperZ = 0, a = 0, b = 0, ride = 0) =>
  out.push(x, base + h / 2, z, kind, w, h, d, value, taperX, taperZ, a, b, ride, 0, 0, 0);

/** Fronts: eaves to the street, a bell gable, a steep gable. */
const EAVES = 0, BELL = 1, STEEP = 2;
/** Walls: red brick, cream plaster, grey stone, ochre plaster. */
const RED = 0, CREAM = 1, GREY = 2, OCHRE = 3;
type House = readonly [width: number, eaves: number, rise: number, bays: number, front: number, wall: number];

/** From the towers outwards. The last houses only show in the widest views. */
const LEFT: readonly House[] = [
  [66, 150, 35, 3, EAVES, RED], [72, 126, 50, 3, STEEP, GREY], [94, 122, 34, 4, EAVES, CREAM], [74, 124, 47, 3, BELL, RED],
  [70, 112, 32, 3, EAVES, GREY], [68, 118, 42, 3, STEEP, OCHRE], [88, 126, 33, 4, EAVES, RED], [72, 112, 44, 3, BELL, CREAM], [90, 116, 34, 4, EAVES, GREY],
];
const RIGHT: readonly House[] = [
  [58, 148, 26, 2, EAVES, GREY], [82, 102, 38, 3, STEEP, CREAM], [76, 126, 48, 3, BELL, RED], [86, 120, 36, 4, EAVES, OCHRE],
  [70, 124, 46, 3, STEEP, GREY], [92, 114, 33, 4, EAVES, RED], [72, 116, 44, 3, BELL, CREAM], [88, 122, 34, 4, EAVES, GREY],
];

/** Where a house takes its lights from: a building of the authored city. */
export interface Homes { facade: Facade; first: number }

function addHouse(out: number[], [w, eaves, rise, bays, front, wall]: House, left: number, z: number, homes: Homes, seed: number) {
  const part = partsTo(out), x = left + w / 2, depth = 32, back = z - depth / 2, tall = eaves + (front === EAVES ? 0 : rise);
  const { cols, rows } = homes.facade;
  // A front as high as its gable, a body behind it.
  for (const [cz, h, d] of [[z, tall, 1.6], [back - 1, eaves, depth - 1]] as const) {
    out.push(x, h / 2, cz, HOUSE, w, h, d, rows, bays, eaves > 130 ? 27 : 26, seed, front + 10 * wall, eaves, rise, cols, homes.first);
  }
  const ridge = front === EAVES ? rise : rise * .72;
  part(x, eaves - .4, back, w + 1, ridge, depth + 3, SLATE, 1, .05, .9);
  part(x, eaves + 1.1, back, w + .6, ridge, depth + 2.6, SNOW, 1 + seed, .05, .9, 0, -.1e-3 + .12e-3 * ((seed * 3.7) % 1));
  part(x, eaves + ridge + .4, back, w * .95, 1.2, 4.4, SNOW, 1);
  if (front === EAVES) {
    part(x, eaves - 3.4, z + .6, w + .6, 3, 3, STONE, 1.05);
    part(x, eaves - .4, z + 1.2, w + .8, 1.2, 4.6, SNOW, 1);
    const count = bays > 3 ? 2 : 1;
    for (let j = 0; j < count; j++) {
      const dx = x + (j - (count - 1) / 2) * w * .42, base = eaves + ridge * .2, face = z - ridge * .1;
      part(dx, base, face - 5, 11.5, 14, 10, DORMER, (seed * 7.3 + j * .4) % 1 > .5 ? 1 : .001);
      for (let k = 0; k < 4; k++) part(dx, base + 14 + k * .8 - .4, face - 5, 13.6 * Math.sqrt(1 - (k / 4.4) ** 2), 1, 11.4, SNOW, 1.3);
    }
  }
  // Chimneys stand on the party walls, with a pot and its cap of snow.
  for (const s of seed > .55 ? [-1, 1] : [seed > .3 ? 1 : -1]) {
    const cx = x + s * (w / 2 - 7), top = eaves + ridge + 9 + 7 * ((seed * 13.7 + s) % 1 + 1) % 7, thick = wall === RED ? 9 : 11;
    part(cx, eaves, back - 4, thick, top - eaves, 8, wall === RED ? BRICK : STONE, .7);
    part(cx, top, back - 4, thick + 2, 1.6, 10, STONE, .8);
    part(cx, top + 1.6, back - 4, thick + 2.2, 1.3, 10.4, SNOW, 1);
    part(cx, top + 2.4, back - 4, 2.4, 4.4, 2.4, METAL);
    part(cx, top + 6.8, back - 4, 3, 1, 3, SNOW, 1);
  }
}

/** A square stone tower with a lit clock under a copper crown. */
function addClock(out: number[], x: number, z: number) {
  const part = partsTo(out), w = 40, shaft = 158, stage = 194;
  part(x, 0, z, w - 4, shaft, w - 4, CLOCK, 0);
  part(x, shaft - 1, z, w + 1, 2.6, w + 1, STONE, 1.1);
  part(x, shaft + 1.6, z, w + 1.6, .9, w + 1.6, SNOW, 1);
  part(x, shaft + 2, z, w - 1, stage - shaft - 2, w - 1, CLOCK, 1, 0, 0, shaft + 20, 11.6);
  part(x, stage, z, w + 3, 2.4, w + 3, STONE, 1.15);
  part(x, stage + 2.4, z, w + 3.4, .9, w + 3.4, SNOW, 1);
  for (const s of [-1, 1]) {
    part(x + s * (w / 2 - 1), stage + 3, z + w / 2 - 1, 2.6, 5, 2.6, STONE, .9, .4, .4);
    part(x + s * (w / 2 - 1), stage + 7.6, z + w / 2 - 1, 2.2, 1.4, 2.2, SNOW, 1);
  }
  out.push(x, stage + 2.4 + 39, z + 2, CROWN, 44, 78, .4, 0, 0, 0, 0, 0, 0, 0, 0, 0);
}

/** One limb: start, length, widths at both ends, direction, `snow` as below. */
function addLimb(out: number[], x: number, y: number, z: number, length: number, width: number, end: number, angle: number, level: number, tone: number, snow: number) {
  out.push(x, y, z, BRANCH, length, width, end, snow, Math.sin(angle), Math.cos(angle), level, tone, 0, 0, x, y);
}

/** A bare tree. Each limb is one instance that the winter vertex stage turns
 *  to its direction. `snow`: how thick it lies; below .3 the tree stands
 *  behind the roofs, which hide what is below 120. Nothing grows higher than
 *  `height`. */
export function addTree(out: number[], x: number, z: number, height: number, seed: number, snow = 1, base = .4) {
  const rnd = mulberry32(`winter-tree:${seed}`), limit = base + height, away = snow < .3;
  let order = 0;
  /** `curl`: how a branch bends along its length, always one way. */
  const grow = (px: number, py: number, angle: number, length: number, width: number, level: number, curl: number) => {
    if (length < height * .035 || length < 3) return;
    const steps = [4, 5, away ? 4 : 3, away ? 2 : 1, 1][level]!, step = length / steps;
    let side = curl > 0 ? -1 : 1, w = width;
    for (let k = 0; k < steps; k++) {
      // Branches arch outwards in one sweep; they do not zigzag.
      angle += level ? curl / steps + (rnd() - .5) * .12 - angle * .1 / steps : (rnd() - .5) * .1;
      const end = w * (1 - (level ? .62 : .4) / steps), ex = px + Math.sin(angle) * step, ey = py + Math.cos(angle) * step;
      if (ey > limit || ey < base) return;
      if (!away || Math.max(py, ey) > 120) addLimb(out, px, py, z + (order++ % 90) * .03, step * 1.04, w, end, angle, level, rnd(), snow);
      px = ex; py = ey; w = end;
      if (!level || level > 2 || !k) continue;
      side = -side;
      grow(px, py, angle + side * (.55 + .3 * rnd()), length * (.46 + .14 * rnd()) * (1 - .5 * k / steps), w * .62, level + 1, side * (.1 + .5 * rnd()));
    }
    if (level > 3) return;
    const forks = level ? 2 : 5, open = level ? .6 : 1.9;
    for (let k = 0; k < forks; k++) {
      const way = (k + .5) / forks - .5, turn = angle + open * way + .16 * (rnd() - .5);
      const long = level ? length * (.42 + .16 * rnd()) : height * (.4 + .1 * rnd()) * (1 - .1 * Math.abs(k - 2));
      grow(px, py, turn, long, w * (level ? .78 : .62), level + 1, way * (level ? .9 : .8) + .3 * (rnd() - .5));
    }
  };
  grow(x, base, .05 * (rnd() - .5), height * .27, height * .042, 0, 0);
}

/** Stems from one root: a shrub in the snow, or dry grass. */
export function addShrub(out: number[], x: number, y: number, z: number, height: number, seed: number, stems = 7) {
  const rnd = mulberry32(`winter-shrub:${seed}`);
  for (let k = 0; k < stems; k++) {
    const angle = ((k + .5) / stems - .5) * 1.9 + .25 * (rnd() - .5), length = height * (.62 + .38 * rnd());
    addLimb(out, x, y, z + k * .03, length, height * .04, height * .022, angle, 3, rnd(), 1);
    if (stems > 6) for (const s of [-1, 1]) {
      const t = .45 + .3 * rnd();
      addLimb(out, x + Math.sin(angle) * length * t, y + Math.cos(angle) * length * t, z + k * .03 + .01, length * .42, height * .026, height * .016, angle + s * .6, 4, rnd(), 1);
    }
  }
}

/** A snowy flight of steps in front of a door. */
function addSteps(part: Part, x: number, z: number, w: number) {
  for (let k = 0; k < 3; k++) {
    part(x, 0, z + (2 - k) * 1.1, w * (1.1 - k * .05), 1.5 * (k + 1), 1.4, STONE, .8);
    part(x, 1.5 * (k + 1), z + (2 - k) * 1.1, w * (1.08 - k * .05), .5, 1.3, SNOW, 1);
  }
}

function addLamp(part: Part, x: number, z: number) {
  part(x, .4, z, 3.6, 3.4, 3.6, METAL, 0, .3, .3);
  part(x, 3.4, z, 1.5, LAMP_HEIGHT - 10, 1.5, METAL, 0, .3, .3);
  part(x, LAMP_HEIGHT - 9, z, 5, .7, .8, METAL);
  part(x, LAMP_HEIGHT - 6.8, z, 2.4, 1, 2.4, METAL);
  // The glass is wider at the top, under a small hipped cap.
  part(x, LAMP_HEIGHT - 5.8, z, 3.6, 7, 3.6, LIGHT, 2.4, -.7, -.7);
  part(x, LAMP_HEIGHT + 1.2, z, 7.2, 3, 7.2, METAL, 0, .75, .75);
  part(x, LAMP_HEIGHT + 2.4, z, 6.2, 2.2, 6.2, SNOW, 1.2, .8, .8);
  part(x, LAMP_HEIGHT + 4.2, z, .8, 2.2, .8, METAL);
}

export interface TownPlan {
  /** Message towers from left to right: edges, height, ground floor. */
  towers: readonly { left: number; right: number; top: number; foot: number }[];
  /** Side buildings of the authored city, left and right of the towers. */
  homes: { left: readonly Homes[]; right: readonly Homes[] };
  /** Front of the side houses, and of the towers. */
  street: number; plane: number;
}

export function addTown(out: number[], { towers, homes, street, plane }: TownPlan): void {
  const part = partsTo(out), rnd = mulberry32("winter-town");
  const from = towers[0]!.left, to = towers[towers.length - 1]!.right;
  let at = from + .5;
  LEFT.forEach((h, i) => { at -= h[0]; addHouse(out, h, at, street, homes.left[i % homes.left.length]!, .13 + (i * .618 + .2) % .86); });
  const west = at;
  at = to - .5;
  RIGHT.forEach((h, i) => {
    addHouse(out, h, at, street, homes.right[i % homes.right.length]!, .13 + (i * .618 + .55) % .86);
    at += h[0];
    // The clock tower stands in a gap beside the first house.
    if (i === 0) { addClock(out, at + 14, street - 18); at += 26; }
  });
  const east = at, middle = (west + east) / 2, long = east - west;

  // The towers touch: a recessed party wall closes each gap.
  for (let i = 1; i < towers.length; i++) {
    const a = towers[i - 1]!, b = towers[i]!;
    part((a.right + b.left) / 2, 0, plane - 7, b.left - a.right + 2, Math.min(a.top, b.top) - 12, 4, BRICK, .42);
  }

  // Tall trees behind the roofs, then the quay.
  for (const [x, size, seed] of [[from - 66, 236, 3], [from - 172, 256, 4], [from - 318, 230, 6], [to + 128, 224, 7], [to + 298, 232, 9]] as const) {
    addTree(out, x, street - 44 - 6 * rnd(), size, seed, .12, 0);
  }
  part(middle, 0, (street - 4) / 2, long + 4000, .7, 4 - street, SNOW, 1);
  part(middle, -8, 0, long + 4000, 8.4, 2.4, QUAY);
  part(middle, .2, .1, long + 4000, 1, 3, SNOW, 1.1);
  const lamps = Math.ceil(long / LAMP_PITCH / 2) + 3;
  for (let i = -lamps; i <= lamps; i++) {
    addLamp(part, LAMP_PHASE + i * LAMP_PITCH, plane / 2);
    // Mooring posts beside the lamps and midway between them.
    for (const s of [.16, .66]) {
      const bx = LAMP_PHASE + (i + s) * LAMP_PITCH;
      part(bx, -6, 1.6, 3, 11, 2.6, QUAY, 1);
      part(bx, 5, 1.6, 3.4, 1.4, 3, SNOW, 1.2);
    }
  }

  // In front of the towers everything stays below the lowest written row.
  const room = Math.min(...towers.map((t) => t.foot));
  const bench = (x: number) => {
    for (const s of [-1, 1]) part(x + s * 6.4, .6, plane / 2 - 1, 1, 3.6, 3, METAL);
    part(x, 4, plane / 2 - 1, 16, .9, 3.4, METAL);
    part(x, 4.8, plane / 2 - .8, 15.6, .9, 3, SNOW, 1.1);
    part(x, 5.4, plane / 2 - 2.6, 16, 2.6, .6, METAL);
    part(x, 8, plane / 2 - 2.6, 16, .7, 1, SNOW, 1.1);
  };
  if (room > 30) towers.forEach((t, i) => {
    const x = (t.left + t.right) / 2, w = t.right - t.left;
    for (const s of [-1, 1]) {
      for (const [d, size] of [[.17, 8], [.235, 9.5]] as const) addShrub(out, x + s * w * d, .5, plane + 5, size, i * 9 + s + size, 9);
      part(x + s * w * .2, .5, plane + 6.2, w * .13, .5, .5, METAL);
      for (const e of [-1, 1]) part(x + s * w * .2 + e * w * .065, .5, plane + 6.2, .8, 4.4, .8, METAL);
    }
    bench(x + (i % 2 ? 1 : -1) * w * .33);
    addSteps(part, x, plane + 2, 15);
    addTree(out, i === 0 ? t.left - 14 : t.left + w * .14, plane / 2 + 2, Math.min(room + 9, 62), 20 + i, 1);
  });
  // Older trees before the houses.
  for (const [x, size, seed] of [
    [from - 184, 128, 31], [from - 268, 74, 32], [from - 372, 104, 33],
    [to + 40, 108, 35], [to + 150, 78, 36], [to + 262, 116, 37], [to + 400, 96, 38],
  ] as const) addTree(out, x, street * .42, size, seed, 1);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1, x = (side < 0 ? from : to) + side * (26 + i * 30 + 14 * rnd());
    if (i % 3) addShrub(out, x, .5, street + 6, 8 + 3 * rnd(), 60 + i, 9);
    else bench(x);
  }
}
