// Either side of the message towers: the blueprint's eight taller and lower
// blocks, each stepping back two to four times on its way up. Their windows keep the addresses they had, box by box.
import type { City } from "../../../city/city";
import type { Facade, World } from "../world";
import { addCrown, addTerrace, type Deck } from "./build";
import { BLOCK, CONCRETE, CYAN, GOLD, LINE, partsTo, PINK, SHOPS, SIGN, VIOLET } from "./parts";

/** From the roof down: share of the rows, columns of windows left out on the
 *  left and on the right, how far the front steps back, how much wider than its
 *  windows it is. Every box stands on the whole of its foot: nothing below it is
 *  narrower, and all of them share the wall at the back. */
type Tier = readonly [share: number, left: number, right: number, back: number, more: number];
const STACKS: Readonly<Record<string, readonly [face: number, ...Tier[]]>> = {
  club: [.7, [.42, 2, 0, 11, 0], [.58, 0, 0, 0, 3]],
  lab: [.15, [.3, 0, 2, 15, 0], [.32, 0, 0, 8, 0], [.38, 0, 0, 0, 3]],
  west: [.6, [.22, 3, 2, 24, 0], [.28, 2, 0, 16, 0], [.24, 0, 0, 8, 0], [.26, 0, 0, 0, 5]],
  gate: [.3, [.36, 0, 2, 11, 0], [.64, 0, 0, 0, 2]],
  market: [.7, [.38, 2, 0, 11, 0], [.62, 0, 0, 0, 2]],
  east: [.2, [.2, 2, 1, 24, 0], [.27, 1, 0, 16, 0], [.29, 0, 0, 8, 0], [.24, 0, 0, 0, 5]],
  signal: [.65, [.34, 0, 1, 15, 0], [.3, 0, 0, 8, 0], [.36, 0, 0, 0, 3]],
  pier: [.1, [.45, 0, 3, 11, 0], [.55, 0, 0, 0, 2]],
};
/** How deep the blocks are at the foot. */
const DEEP = 54;

interface Wall extends Deck { foot: number }

export function addDistrict(out: number[], city: City, facades: ReadonlyMap<string, Facade>, world: World) {
  const part = partsTo(out), fronts = new Map<string, Wall[]>();
  let n = 0;
  for (const b of city.buildings) {
    if (b.isDisplay) continue;
    const f = facades.get(b.id)!, w = b.width * world.scale, seed = n++, grid = f.cols * f.pitchX, left = f.left + w / 2 < world.cx;
    const start = world.indices.get(`${b.id}:0:0`)!, [face, ...tiers] = STACKS[b.id] ?? [.5, [1, 0, 0, 0, 0] as Tier];
    let row = 0, y = f.top, above: Deck | undefined;
    const walls: Wall[] = [];
    fronts.set(b.id, walls);
    tiers.forEach(([share, l, r, back, more], k) => {
      // The ground floor takes what is left of the wall below the last row.
      const last = k === tiers.length - 1, rows = last ? f.rows - row : Math.round(share * f.rows);
      const high = last ? y : rows * f.pitchY, seen = (f.cols - l - r) * f.pitchX, wide = seen + w - grid + more;
      const deck: Deck = { x: f.left + w / 2 + (l - r) * f.pitchX / 2, w: wide, top: y, front: f.z - back, d: DEEP - back };
      out.push(deck.x, y - high / 2, deck.front - deck.d / 2, BLOCK, wide, high, deck.d, rows + face,
        (wide - seen) / 2 + (f.pitchX - f.paneW) / 2, (f.pitchY - f.paneH) / 2, f.pitchX, f.pitchY, f.paneW, f.paneH, f.cols, start + row * f.cols + l);
      walls.push({ ...deck, foot: y - high });
      if (above) addTerrace(part, deck, above, seed + k * 3.1, 1.1);
      else addCrown(part, deck, b.neonRoof!, seed + 11, seed % 3 ? left ? CYAN : PINK : GOLD, 1.05);
      // One thin tube up the edge that shows most.
      if (k === seed % 2) part(deck.x + (left ? .5 : -.5) * wide, y - high, deck.front + .4, .8, high, .5, LINE, 1.7, 0, 0, 0, left ? seed % 2 ? VIOLET : CYAN : PINK);
      if (last) {
        part(deck.x, 0, deck.front + 1, wide + 1, 20, 3, SHOPS, 3, seed * 5.3 + 2);
        part(deck.x, 20, deck.front + 2.4, wide + 1.4, 1.4, 7, CONCRETE, 1.1);
      }
      above = deck; y -= high; row += rows;
    });
  }
  // Neon, all of it on the outer blocks and off the line of the writing, each
  // sign on one wall: from its foot, the wall it hangs on, edge and height above the wall's foot.
  const hang = (id: string, tier: number, edge: number, up: number, w: number, h: number, dim: number, first: number, many: number) => {
    const wall = fronts.get(id)?.[tier];
    if (wall) part(wall.x + edge * (wall.w / 2 - w * .3), wall.foot + up, wall.front + 2.2, w, h, .1, SIGN, dim, first, many);
  };
  hang("west", 2, -1, 24, 25, 30, .75, 0, 1);
  hang("lab", 1, -1, 12, 13, 44, .6, 3, 3);
  hang("east", 2, 1, 14, 19, 74, .75, 1, 3);
  hang("signal", 1, 1, 14, 13, 15, .6, 2, 1);
}
