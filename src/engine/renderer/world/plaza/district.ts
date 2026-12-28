// Either side of the message towers: the blueprint's eight taller and lower
// blocks, each stacked from two to four storeys-high boxes that slide over one
// another. Their windows keep the addresses they had, box by box.
import type { City } from "../../../city/city";
import type { Facade, World } from "../world";
import { addCrown, addGarden } from "./build";
import { BLOCK, CONCRETE, CYAN, GOLD, LINE, MAST, partsTo, PINK, SHOPS, SIGN, TANK, VIOLET } from "./parts";

/** From the roof down: share of the rows, shift along the street, how far the
 *  box stands forward, and how much wider than its windows it is. */
type Tier = readonly [share: number, dx: number, dz: number, more: number];
const STACKS: Readonly<Record<string, readonly Tier[]>> = {
  club: [[.42, 3, -14, 0], [.58, -2, 0, 5]],
  lab: [[.3, -5, -16, -1], [.34, 5, 0, 2], [.36, -1, -7, 5]],
  west: [[.2, 8, -20, -2], [.3, -6, 0, 2], [.24, 5, -10, 0], [.26, -2, 6, 10]],
  gate: [[.36, -5, -14, 0], [.64, 1, 0, 3]],
  market: [[.38, 5, -14, 0], [.62, -1, 0, 3]],
  east: [[.18, -7, -20, -2], [.26, 6, 0, 2], [.3, -5, -10, 1], [.26, 2, 6, 10]],
  signal: [[.34, 5, -16, -1], [.3, -5, 0, 2], [.36, 1, -7, 5]],
  pier: [[.45, -4, -14, -2], [.55, 2, 0, 4]],
};

export function addDistrict(out: number[], city: City, facades: ReadonlyMap<string, Facade>, world: World) {
  const part = partsTo(out);
  let n = 0;
  for (const b of city.buildings) {
    if (b.isDisplay) continue;
    const f = facades.get(b.id)!, w = b.width * world.scale, x = f.left + w / 2, d = 50, seed = n++;
    const start = world.indices.get(`${b.id}:0:0`)!, tiers = STACKS[b.id] ?? [[1, 0, 0, 0]], grid = f.cols * f.pitchX, left = x < world.cx;
    let row = 0, y = f.top, roof: [number, number, number, number] | undefined;
    tiers.forEach(([share, dx, dz, more], k) => {
      // The ground floor takes what is left of the wall below the last row.
      const last = k === tiers.length - 1, rows = last ? f.rows - row : Math.round(share * f.rows);
      const high = last ? y : rows * f.pitchY, wide = w + more, front = f.z + dz;
      roof ??= [x + dx, wide, front, f.top];
      out.push(x + dx, y - high / 2, front - d / 2, BLOCK, wide, high, d, rows,
        (wide - grid) / 2 + (f.pitchX - f.paneW) / 2, (f.pitchY - f.paneH) / 2, f.pitchX, f.pitchY, f.paneW, f.paneH, f.cols, start + row * f.cols);
      if (k) {
        // What a box leaves free of the one below it is a garden.
        part(x + dx, y, front - d / 2, wide + 1.6, 1.3, d + 1.6, CONCRETE, 1.15);
        if (dz > tiers[k - 1]![2]) addGarden(part, x + dx, wide, y + 1.3, front, seed + k * 3.1, 17, .34);
      }
      // One thin tube up the edge that shows most.
      if (k === (seed % 2)) part(x + dx + (left ? .5 : -.5) * wide, y - high, front + .4, .8, high, .5, LINE, .42, 0, 0, 0, left ? seed % 2 ? VIOLET : CYAN : PINK);
      if (last) {
        part(x + dx, 0, front + 1, wide + 1, 20, 3, SHOPS, 3, seed * 5.3 + 2);
        part(x + dx, 20, front + 2.4, wide + 1.4, 1.4, 7, CONCRETE, 1.1);
      }
      y -= high; row += rows;
    });
    const [rx, rw, front, top] = roof!;
    addCrown(part, rx, rw, top, front, 44, b.neonRoof!, .34, seed % 3 ? left ? CYAN : PINK : GOLD);
    if (seed % 2) part(rx, top + 1.6, front - 30, 5, 30 + 6 * (seed % 3), .1, MAST, seed);
    else part(rx - 10, top + 1.6, front - 34, 15, 17, .1, TANK, seed);
  }
  // Neon, all of it on the outer blocks and off the line of the writing.
  const at = (id: string) => { const f = facades.get(id)!, b = city.buildings.find((t) => t.id === id)!; return [f.left, b.width * world.scale, f.z] as const; };
  const [wx, , wz] = at("west"), [ex, ew, ez] = at("east"), [lx, , lz] = at("lab"), [sx, sw, sz] = at("signal");
  part(wx + 9, 196, wz + 8, 25, 30, .1, SIGN, .75, 0, 1);
  part(lx + 8, 66, lz + 3, 13, 44, .1, SIGN, .6, 3, 3);
  part(ex + ew - 6, 132, ez + 8, 19, 74, .1, SIGN, .75, 1, 3);
  part(sx + sw - 9, 74, sz + 3, 14, 16, .1, SIGN, .6, 2, 1);
}
