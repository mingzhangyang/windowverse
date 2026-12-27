// The residential waterfront: 鎏金水岸's blueprint, rows and pane keys as the
// timeline knows them, built as four apartment towers over gardens, quayside
// houses and an embankment. Only the projected grid differs from ../world.
import { mulberry32, type Building, type City } from "../../../city/city";
import type { Skin } from "../skin";
import type { Facade, World } from "../world";
import { pierHalf, riverY } from "./shaders";

const K = 1.085, SIDE = .935, ROW = .74;
export const podiumHeight = 139;
/** Least wall between the outermost windows and the tower's corner. */
const EDGE = 3.3;
export const ferryStart = 389, ferryDepth = 237;
export const lampSpacing = 118, lampZ = -1.65;
/** Share of a grid cell that is window. The rest is mullion and floor slab. */
export const paneShare = { x: .87, y: .85 };

/** The boat wraps well outside the camera, together with its wake. */
export function ferryOffsetAt(ms: number): number {
  return 1400 - ((1400 + ms * .006) % 2800);
}
export function crownHeight(id: string): number {
  return id === "west-hall" ? 88 : id === "gallery" ? 46 : id === "atrium" ? 74 : 52;
}
/** Column lines that carry a pier: two in from each side, `bays` between.
 *  The facade shader derives the same lines from (columns, bays). */
export function pierLines(cols: number, bays: number): number[] {
  return Array.from({ length: bays + 1 }, (_, j) => 2 + Math.floor((cols - 4) * j / bays + .5));
}
const baysOf = (id: string) => id === "gallery" ? 2 : 3;

/** The part of a tower's authored grid that is built, and at what pitch. */
export interface Grid { col: number; cols: number; row: number; rows: number; pitchX: number; pitchY: number; bottom: number }
export interface Unit { kind: string; map: { placements: readonly { buildingId: string; row: number; col: number; brightness: number }[] } }
/** Floors above the writing, so that the skyline steps as it was composed. */
const FLOORS_ABOVE: Record<string, number> = { "west-hall": 6, gallery: 4, atrium: 5, "east-hall": 2 };
const FLOORS_BELOW = 5, SIDE_COLS = 2, LARGEST = 1.27, TALLEST = 440;

/** The blueprint's grid leaves room for words and moving lines. A page of
 *  single characters needs less, so its towers are built with fewer and
 *  larger windows: two columns beside the widest glyph, five floors below.
 *  Rows stay level across towers, because their bottom rows are level. */
export function planGrid(city: City, units: readonly Unit[]): Map<string, Grid> {
  const towers = city.buildings.filter((b) => b.isDisplay);
  const floors = Math.min(...towers.map((b) => b.windowRows));
  const used = new Map<string, [number, number]>();
  let high = Infinity, low = -Infinity;
  let whole = !units.length || units.some((u) => u.kind === "scroll");
  for (const u of units) for (const p of u.map.placements) {
    if (!(p.brightness > 0)) continue;
    const b = towers.find((t) => t.id === p.buildingId)!, now = used.get(b.id) ?? [Infinity, -Infinity];
    used.set(b.id, [Math.min(now[0], p.col), Math.max(now[1], p.col)]);
    const level = p.row - (b.windowRows - floors);
    high = Math.min(high, level); low = Math.max(low, level);
  }
  const first = towers[0]!, baseX = (first.windowWidth + first.windowGapX) * K * SIDE, baseY = (first.windowHeight + first.windowGapY) * ROW;
  const usable = (b: Building) => b.width * K * SIDE - 2 * EDGE;
  let scale = LARGEST;
  for (const [id, [a, b]] of used) scale = Math.min(scale, usable(towers.find((t) => t.id === id)!) / ((b - a + 1 + 2 * SIDE_COLS) * baseX));
  if (!used.size || scale < 1.06) whole = true;
  if (whole) scale = 1;
  return new Map(towers.map((b) => {
    const pitchX = baseX * scale, pitchY = baseY * scale, extra = b.windowRows - floors;
    if (whole) return [b.id, { col: 0, cols: b.windowCols, row: 0, rows: b.windowRows, pitchX, pitchY, bottom: podiumHeight }];
    const [a, z] = used.get(b.id) ?? [Math.floor(b.windowCols / 2), Math.floor((b.windowCols - 1) / 2)];
    let cols = Math.min(b.windowCols, Math.floor(usable(b) / pitchX + 1e-6));
    if ((cols - (z - a + 1)) % 2) cols--;
    const col = Math.max(0, Math.min(b.windowCols - cols, Math.round((a + z + 1 - cols) / 2)));
    const last = Math.min(floors - 1, low + FLOORS_BELOW);
    const room = Math.floor((TALLEST - podiumHeight) / pitchY) - (last - high + 1);
    const above = Math.max(1, Math.min(high + extra, FLOORS_ABOVE[b.id] ?? 4, room));
    const row = Math.max(0, high + extra - above);
    return [b.id, { col, cols, row, rows: last + extra - row + 1, pitchX, pitchY, bottom: podiumHeight }];
  }));
}

type Box = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value?: number, tx?: number, tz?: number) => void;
const boxes = (out: number[]): Box => (x, base, z, w, h, d, kind, value = 0, tx = 0, tz = 0) => {
  out.push(x, base + h * .5, z, kind, w, h, d, value, tx, tz, 0, 0, 0, 0, 0, 0);
};
const TREE = 8, SHOP = 10, HOUSE = 42, STONE = 43, FLATS = 44, SLATE = 45, CROWN = 46, GLASS = 47, RECEIVER = 48;
const EMITTER = 4, FAR = 5, DARK = 7, HULL = 53, SALOON = 54, MASTHEAD = 55, BUOY = 56, RAILING = 57;

function addTower(batch: number[], id: string, f: Facade, w: number, d: number, first: number): void {
  const box = boxes(batch), rnd = mulberry32(`residence:${id}`);
  const x = f.left + w / 2, front = f.z, z = front - d / 2, h = f.top, bays = baysOf(id);
  const x0 = f.left + f.ox + f.paneW / 2, y0 = h - f.oy - f.paneH / 2;
  /** Stone that is lit by the addressed windows around it. */
  const receiver = (cx: number, base: number, cz: number, rw: number, rh: number, rd: number, finish: number) =>
    batch.push(cx, base + rh / 2, cz, RECEIVER, rw, rh, rd, finish, x0, y0, f.pitchX, f.pitchY, f.cols, f.rows, first, 0);
  const lines = pierLines(f.cols, bays), at = (line: number) => x0 + (line - .5) * f.pitchX;

  // Corner pilasters: a broad one at the edge, a slim return behind it.
  // Where the wall beside the grid is wide enough, a bay of narrow windows
  // stands between the two.
  const under = Math.ceil(podiumHeight / f.pitchY), floors = f.rows + under, floor0 = y0 - (floors - .5) * f.pitchY;
  for (const s of [-1, 1]) {
    const inner = w / 2 - f.ox + .3, outer = w / 2 + 3.2, wall = outer - inner;
    const jamb = (from: number, to: number, fw: number, finish: number) =>
      receiver(x + s * (from + to) / 2, 0, front + fw / 2 - 1.6, to - from, h + 3, fw, finish);
    if (wall > 17) {
      const wing = wall - 11.4;
      jamb(inner, inner + 4.6, 3.6, .92);
      jamb(outer - 6.8, outer, 6.4, 1.05);
      box(x + s * (inner + 4.6 + wing / 2), floor0, front, wing, floors * f.pitchY, .6, FLATS, .3 + s * .11 + rnd(), wing / Math.max(1, Math.round(wing / 12)), f.pitchY);
      for (let r = 1; r < floors; r++) if (r % 3 === 2 || rnd() < .2) {
        box(x + s * (inner + 4.6 + wing / 2), floor0 + r * f.pitchY - 1.1, front + 1.2, wing, 1.8, 2.8, STONE, .95);
      }
    } else jamb(inner, outer, 5.4, 1.05);
    box(x + s * (w / 2 + 1), 0, front - 5, 3.6, h + 1, 5, STONE, .7);
  }
  lines.forEach((line, j) => {
    const major = j === 0 || j === bays;
    receiver(at(line), podiumHeight - 6, front + .4, pierHalf * 1.7, h - podiumHeight + 6, major ? 2.2 : 1.6, major ? 1.08 : .96);
    box(at(line), 0, front + .4, pierHalf * 1.7, podiumHeight - 6, major ? 2.2 : 1.6, STONE, major ? 1.08 : .96);
  });
  // Every third floor steps forward; balconies on alternate bays go further.
  const lip = (f.pitchY - f.paneH) * .56;
  for (let r = 2; r < f.rows; r += 3) {
    const y = y0 - (r - .5) * f.pitchY - lip / 2;
    receiver(x, y, front, w - 2 * f.ox, lip, 1.5, .84);
  }
  for (let r = 1; r < f.rows; r++) for (let bay = 0; bay < bays; bay++) if (rnd() < .3) {
    const a = at(lines[bay]!), b = at(lines[bay + 1]!);
    receiver((a + b) / 2, y0 - (r - .5) * f.pitchY - lip / 2, front + .2, b - a - pierHalf * 2, lip, 1.9, 1.15);
  }
  // The floors below the writing: the same grid without addresses, down to
  // the gardens, with deeper balconies.
  box(at(0) + f.cols * f.pitchX / 2, floor0, front, f.cols * f.pitchX, under * f.pitchY, .5, FLATS, rnd(), f.pitchX, f.pitchY);
  for (let r = 1; r < under; r++) for (let bay = 0; bay < bays; bay++) {
    const deep = rnd() < .42, a = at(lines[bay]!), b = at(lines[bay + 1]!), y = floor0 + r * f.pitchY;
    box((a + b) / 2, y - .9, front + (deep ? 1.6 : .6), b - a - pierHalf * 2, 1.6, deep ? 4.4 : 2, STONE, 1.05);
    if (deep) box((a + b) / 2, y + .7, front + 3.5, b - a - pierHalf * 2, 3.4, .4, GLASS);
  }
  // Roof line, parapet and planting on both shoulders.
  box(x, h, z, w + 7, 3.2, d + 5, STONE, 1.15);
  box(x, h + 3.2, front - 1, w + 2, 3.4, .6, GLASS);
  const garden = (cx: number, base: number, size: number) => {
    for (let j = 0; j < 3; j++) {
      const s = size * (.62 + .5 * rnd());
      box(cx + (j - 1) * size * .62, base - s * .06, front - 5 - j * .7, s * 1.25, s, .1, TREE, 1 + rnd());
    }
  };
  const rise = crownHeight(id);
  // Every crown stands on the roof line. Nothing hangs over the floors below.
  if (id === "west-hall") {
    // A stepped lantern: a glazed shaft between two tall piers, setbacks on
    // both sides, every ledge washing the stone above it with light.
    const step = (dx: number, base: number, tw: number, top: number, z0: number, kind: number, value = 0) => {
      box(x + dx * w, h + base, z0 - 13, tw * w, top - base, 26, kind, value, 0, 0);
      box(x + dx * w, h + top, z0 - 12, tw * w + 2.6, 1.8, 29, STONE, 1.3);
    };
    step(0, 0, .66, 45, front - 8, FLATS, 3.2);
    step(0, 45, .47, 67, front - 14, CROWN);
    box(x, h + 3, front - 4, w * .125, 42, 12, FLATS, 8.4, w * .125 / 3, 10.5);
    box(x, h + 45, front - 17, w * .12, rise - 47, 26, CROWN, 1);
    for (const s of [-1, 1]) {
      const pier = (at: number, base: number, pw: number, top: number, ahead: number, value = 0) => {
        box(x + s * at * w, h + base, front - ahead, pw * w, top - base, 6, value ? STONE : CROWN, value);
        box(x + s * at * w, h + top, front - ahead, pw * w + 1.6, 1.4, 7.4, STONE, 1.3);
      };
      pier(.083, 45, .055, rise - 1, 9);
      pier(.083, 3.2, .044, 45, .6);
      pier(.2, 45, .06, 71, 12);
      pier(.2, 3.2, .05, 48, 4);
      pier(.31, 3.2, .045, 50, 5);
      // Terrace: a glasshouse frame, planting and a low wall.
      box(x + s * w * .41, h, front - 12, w * .15, 13, 20, STONE, .9);
      box(x + s * w * .41, h + 13, front - 2.4, w * .16, 3, .5, GLASS);
      for (const j of [-1, 1]) box(x + s * w * (.41 + j * .07), h + 13, front - 14, 1.1, 21, 1.1, SLATE);
      box(x + s * w * .41, h + 33.4, front - 14, w * .15, 1.1, 1.1, SLATE);
      garden(x + s * w * .4, h + 13, 15);
      garden(x + s * w * .485, h + 3, 11);
    }
    return;
  }
  if (id === "atrium") {
    // The same stone and bays as the tower, stepping in floor by floor to a
    // tall middle with its piers on the tower's own column lines.
    const mass = (a: number, b: number, top: number, back: number, seed: number) => {
      box(x + (a + b) / 2, h + 3, front - back - 13, b - a, top - 3, 26, FLATS, seed);
      for (let y = 15.9; y < top - 6; y += 12.9) box(x + (a + b) / 2, h + y, front - back + .3, b - a, 1.5, 2, STONE, .95);
      box(x + (a + b) / 2, h + top, front - back - 12, b - a + 4.4, 2.6, 29, STONE, 1.05);
    };
    const pier = (at: number, pw: number, top: number, back: number) =>
      box(x + at, h + 3, front - back + 1, pw, top - 3, 4, STONE, 1);
    const axis = at(lines[2]!) - x, half = w / 2;
    mass(-half * .78, half * .76, 29, 8, 5.2);
    mass(-half * .62, half * .56, 42, 11, 5.6);
    mass(-axis * 2.5, axis * 2.5, 55, 5, 5.4);
    for (const s of [-1, 1]) {
      pier(s * axis, 5.4, 55, 4);
      pier(s * axis * 2.38, 7, 55, 4);
      pier(s * half * .74, 5, 29, 7);
      garden(x + s * half * .86, h + 3, 25);
      garden(x + s * half * .64, h + 31, 12);
    }
    // Plant room in dark metal, and a pergola beside it.
    box(x + axis * 1.5, h + 57.6, front - 18, axis * 1.9, rise - 57.6, 22, SLATE, .1);
    box(x + axis * 1.5, h + rise, front - 18, axis * 1.9 + 3, 1.6, 24, SLATE, .3);
    for (let j = 0; j < 7; j++) box(x - axis * (2.3 - j * .4), h + 57.6, front - 9, .8, 8, .8, SLATE, .2);
    box(x - axis * 1.1, h + 65.2, front - 9, axis * 2.6, 1.1, 1.6, SLATE, .3);
    return;
  }
  // Penthouses: two volumes under broad eaves, one a storey taller, with
  // glazed living rooms opening onto the planted terrace.
  const tall = id === "east-hall" ? 1 : -.4;
  for (const [shift, share, top, depth] of [[tall * .24, .4, rise, 12], [-.27, .34, rise * .56, 6], [.27, .34, rise * .62, 7]] as const) {
    const cx = x + shift * w, pw = w * share, pz = front - depth;
    box(cx, h + 3, pz - 15, pw, top - 3, 30, FLATS, 5 + rnd());
    const n = Math.max(2, Math.round(pw / 15));
    for (let i = 0; i <= n; i++) box(cx + pw * (i / n - .5), h + 3, pz + .6, i % n ? 1.6 : 3.6, top - 3, 2.4, STONE, .95);
    // Eaves: a bright soffit edge under a thin dark roof.
    box(cx, h + top, pz - 12, pw + 13, 1.3, 36, STONE, 1.35);
    box(cx, h + top + 1.3, pz - 12, pw + 15, 1.7, 38, SLATE, .25);
    if (depth < 12) {
      box(cx, h + 4.5, pz + 1.9, pw * .74, 10, .5, SHOP, rnd() * .5);
      for (const j of [-1, 1]) garden(cx + j * pw * .46, h + 3, 15 + 4 * rnd());
    }
  }
}

/** The city behind the towers, in four depths: neighbours in stone, pale
 *  slabs behind their trees, high-rises in clusters, and the haze's own row.
 *  Every high-rise is made of wings around a core, never of one box.
 *  Kind 5 reads: value = storey height, grid = (bay, share of lit rooms,
 *  finish 0 blue, 1 pale, 2 stone, 3 beacon; seed). */
function addCity(batch: number[], cx: number, tree: (x: number, z: number, size: number, base?: number) => void): void {
  const rnd = mulberry32("residence:city");
  const part = (x: number, base: number, z: number, w: number, h: number, d: number, storey: number, bay: number, share: number, finish: number, seed: number) =>
    batch.push(x, base + h / 2, z, FAR, w, h, d, storey, bay, share, finish, seed, 0, 0, 0, 0);
  const tower = (x: number, z: number, w: number, h: number, finish: number, storey: number, share: number) => {
    const seed = rnd(), form = rnd(), bay = storey * (.82 + .2 * rnd()), front = z + 12, side = seed < .5 ? -1 : 1;
    const wing = (at: number, share2: number, drop: number, ahead: number, k: number) =>
      part(x + at * w, 0, front + ahead - 14, share2 * w, h - drop, 28, storey, bay, share, finish, (seed + k) % 1);
    if (form < .45) {
      // A core with two wings, one of them a few floors lower.
      wing(0, .34, 0, 0, 0);
      wing(-.33, .34, storey * (side < 0 ? 3 : 1), 6, 0);
      wing(.33, .34, storey * (side > 0 ? 3 : 1), 6, 0);
    } else if (form < .8) {
      // Four slim bays, every other one forward.
      const fall = storey * (1 + Math.floor(2 * rnd()));
      wing(-.375, .25, fall, 5, 0); wing(-.125, .25, 0, 0, .31); wing(.125, .25, 0, 5, .31); wing(.375, .25, fall, 0, 0);
    } else {
      wing(-side * .2, .6, 0, 4, 0);
      wing(side * .3, .4, storey * (3 + 6 * rnd()), 0, .57);
    }
    // Lift room, parapet and, on the tallest, a red lamp.
    const top = w * (.16 + .16 * rnd()), at = x + side * w * .1;
    part(at, h, front - 16, top, storey * (.9 + .8 * rnd()), 14, 99, 99, 0, finish, seed);
    if (rnd() < .5) part(at - side * top, h, front - 14, top * .5, storey * .6, 8, 99, 99, 0, finish, seed);
    if (h > 390 && rnd() < .6) part(at, h + storey * 1.8, front - 16, 1.5, 1.9, 2, 1, 1, 0, 3, 0);
  };
  // Clusters: fractions of the half width of the view, reach, height added.
  const clusters = [[-1.02, .1, 150], [-.74, .06, 120], [-.33, .1, 60], [.02, .08, 50], [.36, .08, 60], [.8, .07, 95], [.99, .12, 130]] as const;
  const peak = (u: number) => clusters.reduce((m, [at, reach, rise]) => Math.max(m, rise * Math.exp(-(((u - at) / reach) ** 2))), 0);
  for (const [n, z, w, low, vary, reach, storey, finish] of [
    [30, -1330, 58, 250, 90, 1.5, 6.2, 0], [27, -700, 54, 215, 80, 1.3, 6.2, 0], [22, -390, 52, 150, 66, .45, 5.8, 1],
  ] as const) for (let i = -n; i <= n; i++) {
    const depth = 1085 - z, u = (i + .7 * (rnd() - .5)) / n * 1.35, k = finish ? 1 : depth / 1785;
    if (rnd() < (finish ? .2 : .12)) continue;
    tower(cx + u * .56 * depth, z - 90 * rnd(), w * (.8 + .5 * rnd()) * (.55 + .45 * k), low + vary * rnd() + peak(u) * reach * k * (.6 + .5 * rnd()), finish, storey * (.92 + .2 * rnd()), finish ? .26 : .24 + .14 * rnd());
  }
  // Trees on the rise behind the neighbours.
  for (let i = -22; i <= 22; i++) if (rnd() > .2) tree(cx + i * 37 + 22 * rnd(), -168 - 20 * rnd(), 46 + 34 * rnd(), 82 + 24 * rnd());
  // The neighbours: long, low, banded in stone, a set-back floor on top.
  const box = boxes(batch);
  for (let i = -6; i <= 6; i++) {
    const w = 104 + 56 * rnd(), x = cx + i * 158 + 30 * (rnd() - .5), h = 12.6 * (8 + Math.floor(2.7 * rnd())), z = -96 - 24 * rnd(), seed = rnd();
    part(x, 0, z, w, h, 40, 12.6, 9.5, .25, 2, seed);
    part(x + (seed - .5) * w * .3, h, z - 7, w * .56, 11.5, 26, 11.5, 9.5, .3, 2, seed * .7);
    box(x, h, z + 1, w + 5, 2, 44, STONE, .8);
    box(x + (seed - .5) * w * .3, h + 11.5, z - 6, w * .6, 1.8, 30, SLATE, .5);
    for (let k = 6; k * 12.6 < h; k++) box(x, k * 12.6 - 1, z + 20.4, w + 1.5, 1.8, 2.6, STONE, .62);
    const shaft = x + (seed < .5 ? -1 : 1) * w * .27;
    part(shaft, 0, z + 4, w * .13, h + 9, 40, 12.6, w * .13, .5, 2, (seed + .4) % 1);
    box(shaft, h + 9, z + 4, w * .13 + 3, 1.6, 43, STONE, .8);
  }
}

function addGrounds(batch: number[], cx: number, plane: number): void {
  const box = boxes(batch), rnd = mulberry32("residence:grounds");
  const tree = (x: number, z: number, size: number, base = 0) =>
    box(x, base - size * .02, z, size * (1.16 + .3 * rnd()), size, .1, TREE, rnd());
  addCity(batch, cx, tree);

  // Tall trees between the towers' podium and the houses.
  for (let i = -21; i <= 21; i++) tree(cx + i * 41 + 22 * rnd(), Math.max(plane + 6, -30) + 3 * rnd(), (Math.abs(i) > 12 ? 62 : 74) + (Math.abs(i) > 12 ? 30 : 46) * rnd());
  // Houses of two and three floors under hipped slate, never evenly spaced.
  for (let i = -7; i <= 7; i++) {
    if (((i % 4) + 4) % 4 === 3) continue;
    const x = cx + i * 118 + 34 * (rnd() - .5), w = 66 + 40 * rnd(), floors = rnd() < .4 ? 4 : 3, h = 16 * floors, seed = rnd();
    box(x, 0, -13, w, h, 10, HOUSE, seed);
    box(x, h, -13, w + 9, 15 + 6 * rnd(), 24, SLATE, 0, .16 + .2 * rnd(), .96);
    box(x, h - .6, -9, w + 12, 1.2, 9, STONE, 1.2);
    for (let k = 1; k < floors; k++) box(x, 16 * k - .7, -7.6, w + 1.4, 1.4, 1.6, STONE, .95);
    // A wing that steps forward with its own gable, and a balcony.
    const wing = x + (seed < .5 ? -1 : 1) * w * .31, ww = w * .3;
    box(wing, 0, -9, ww, h - 5, 6, HOUSE, seed + .31);
    box(wing, h - 5, -8, ww + 8, 12, 13, SLATE, 0, .94, .1);
    if (i % 3) box(2 * x - wing, 1, -7.4, w * .42, 11, .7, SHOP, .5 * rnd());
  }
  // Riverside trees stand clear of some fronts and crowd others.
  for (let i = -23; i <= 23; i++) if (rnd() > .27) tree(cx + i * 36 + 28 * rnd(), -4 - 1.4 * rnd(), 34 + 46 * rnd() ** 1.5);
  for (let i = -30; i <= 30; i++) if (rnd() > .35) tree(cx + i * 27 + 15 * rnd(), -2.6, 11 + 11 * rnd());

  // Pier: deck on piles, white railings, a lit shelter under a thin roof.
  const pier = cx + 493;
  box(pier, .6, 32, 168, 2.6, 34, STONE, .9);
  for (let i = -6; i <= 6; i++) box(pier + i * 13, riverY - 2, 47, 3, -riverY + 3, 3, STONE, i % 2 ? .4 : .7);
  box(pier, riverY + 9, 47, 164, 1.6, 2, STONE, .3);
  box(pier, 3.2, 49.4, 164, 6.4, .1, RAILING);
  for (const i of [-1.45, -.5, .5, 1.45]) box(pier + i * 21, 3, 44, 1.5, 21, 1.5, STONE, 1.2);
  box(pier, 23.6, 34, 78, 1.2, 30, STONE, 1.4);
  box(pier, 24.8, 34, 81, 3.6, 33, SLATE, .5, .06, .4);
  box(pier, 22.7, 36, 66, .8, 20, EMITTER, .85);
  box(pier + 2, 4, 26, 42, 14, 6, SHOP, .1);
  for (const i of [-5, -3.6, 3.4, 4.9]) {
    box(pier + i * 15, 3, 45, .8, 19, .8, DARK);
    box(pier + i * 15, 22, 45, 2, 1.7, 2, EMITTER, 1.5);
  }

  // Ferry, drawn at its place at time zero; the vertex shader moves it.
  const hull = cx + ferryStart, y = riverY;
  box(hull, y - 1, ferryDepth, 94, 7.4, 18, HULL, 0, -.13, -.1);
  box(hull + 1, y + 6.2, ferryDepth, 97, 1.1, 20, HULL, .75);
  box(hull + 4, y + 7, ferryDepth, 76, 12.4, 16, SALOON);
  box(hull - 38, y + 7, ferryDepth, 9, 10.6, 14, SALOON);
  box(hull + 1, y + 19.2, ferryDepth, 92, 1.8, 19, HULL, 1.15);
  box(hull + 4, y + 21, ferryDepth + 6, 66, 3.4, .1, RAILING);
  box(hull + 14, y + 21, ferryDepth, 20, 2.2, 7, HULL, .5);
  for (const j of [-.7, .85]) box(hull + 4 + j * 24, y + 3.2, ferryDepth + 10.4, 5.4, 5.4, .9, BUOY);
  box(hull - 21, y + 21, ferryDepth, .9, 11, .9, HULL, .8);
  box(hull - 21, y + 32, ferryDepth, 1.7, 1.8, 1.7, MASTHEAD);
}

/** `pane`: where the opening shot starts. It must exist, so if it is left out
 *  the nearest window without writing takes its place. */
export function buildWaterfront(city: City, skin: Skin, stride: number, units: readonly Unit[] = [], pane: string | null = null): World {
  const plan = city.blueprint!, shot = plan.composition, batch: number[] = [], box = boxes(batch);
  const indices = new Map<string, number>(), facades = new Map<string, Facade>();
  const towers = city.buildings.filter((b) => b.isDisplay);
  const plane = -Math.min(...shot.skyline.filter((p) => p.role === "display").map((p) => p.setback)) * K;
  const textLeft = Math.min(...towers.map((b) => b.x)) * K, textRight = Math.max(...towers.map((b) => b.x + b.width)) * K;
  const grids = planGrid(city, units);
  const height = (b: Building) => { const g = grids.get(b.id)!; return g.bottom + g.rows * g.pitchY + EDGE; };
  const textTop = Math.max(...towers.map((b) => height(b) + crownHeight(b.id)));
  const cx = (textLeft + textRight) / 2;
  addGrounds(batch, cx, plane);
  city.buildings.forEach((b, i) => {
    const plot = shot.skyline[i]!, first = indices.size;
    if (plot.id !== b.id) throw Error(`蓝图顺序不一致：${b.id}`);
    const sx = b.isDisplay ? K * SIDE : K, sy = ROW;
    const w = b.width * sx, left = b.x * K + (b.width * K - w) / 2, d = plot.footprintDepth * K;
    // The towers' neighbours move back into the city; their windows keep
    // their places in the atlas.
    const top = b.isDisplay ? height(b) : b.height * .67, front = -plot.setback * K - (b.isDisplay ? 0 : 320);
    if (b.windows.length) {
      const g = grids.get(b.id) ?? { col: 0, cols: b.windowCols, row: 0, rows: b.windowRows,
        pitchX: (b.windowWidth + b.windowGapX) * sx, pitchY: (b.windowHeight + b.windowGapY) * sy, bottom: 0 };
      const paneW = g.pitchX * paneShare.x, paneH = g.pitchY * paneShare.y;
      // Offsets are to the authored row 0 and column 0, built or not, so a
      // pane key finds its place without knowing what was left out.
      facades.set(b.id, {
        left, top, z: front, pitchX: g.pitchX, pitchY: g.pitchY, paneW, paneH, cols: g.cols, rows: g.rows,
        ox: (w - g.cols * g.pitchX + g.pitchX - paneW) / 2 - g.col * g.pitchX,
        oy: EDGE + (g.pitchY - paneH) / 2 - g.row * g.pitchY,
      });
      for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) indices.set(`${b.id}:${g.row + r}:${g.col + c}`, indices.size);
    }
    if (!b.isDisplay) {
      batch.push(left + w / 2, top / 2, front - d / 2, FAR, w, top, d, 5.8, 6, .26, 1, (i * .37) % 1, 0, 0, 0, 0);
      return;
    }
    const grid = grids.get(b.id)!, whole = facades.get(b.id)!;
    const f = { ...whole, ox: whole.ox + grid.col * whole.pitchX, oy: whole.oy + grid.row * whole.pitchY };
    batch.push(left + w / 2, top / 2, front - d / 2, 1, w, top, d, f.rows + baysOf(b.id) * .1,
      f.ox, f.oy, f.pitchX, f.pitchY, f.paneW, f.paneH, f.cols, first);
    addTower(batch, b.id, f, w, d, first);
  });
  box(cx, -12, -3000, 12000, 12, 6000, 6);
  box(cx, riverY, 0, 9000, -riverY, 2, DARK, 1);
  box(cx, 0, 1.1, 3600, 5.6, .1, RAILING);
  box(cx, riverY - 2, 725, 9000, 2, 1450, 11);
  const lamps = Math.ceil(3000 / lampSpacing);
  for (let i = -lamps; i < lamps; i++) {
    // Match quayLight() in the shaders: materials, lens and reflections.
    const centre = (i + .5) * lampSpacing, x = centre + 34 * Math.sin(centre * .71);
    if (Math.abs(x - cx) > 3000) continue;
    box(x, 0, lampZ, .9, 25, .9, DARK);
    box(x, 24, lampZ, 2.7, 2.6, 2.3, EMITTER, 2.2 + 1.1 * Math.sin(centre * .37));
  }
  // City first, then what the shore program draws. Both nearest first: the
  // towers hide most of the city and foliage overlaps a great deal, so the
  // depth test can drop what is never seen.
  const own: number[][] = [], shore: number[][] = [];
  for (let i = 0; i < batch.length; i += stride) {
    const one = batch.slice(i, i + stride), kind = one[3]!;
    (kind === TREE || kind >= 50 ? shore : own).push(one);
  }
  shore.sort((a, b) => b[2]! - a[2]!);
  const front = (b: number[]) => Math.round(b[2]! + b[6]! / 2);
  own.sort((a, b) => front(b) - front(a));
  const standIns = new Map<string, string>();
  if (pane && !indices.has(pane)) {
    const [id, row, col] = pane.split(":") as [string, string, string], g = grids.get(id);
    const written = new Set(units.flatMap((u) => u.map.placements.map((p) => `${p.buildingId}:${p.row}:${p.col}`)));
    let nearest = Infinity;
    if (g) for (let r = g.row; r < g.row + g.rows; r++) for (let c = g.col; c < g.col + g.cols; c++) {
      const key = `${id}:${r}:${c}`, away = Math.hypot(r - Number(row), c - Number(col));
      if (away < nearest && !written.has(key)) { nearest = away; standIns.set(pane, key); }
    }
    const shown = standIns.get(pane);
    if (shown) indices.set(pane, indices.get(shown)!);
  }
  return {
    skin, standIns, focus: indices.get(pane ?? "") ?? -1, shoreStart: own.length, winter: false, noir: false, instances: new Float32Array([...own, ...shore].flat()),
    indices, facades, scale: K, cx, plane, textLeft, textRight, textWidth: textRight - textLeft, textTop, lampSpacing, lampZ,
  };
}
