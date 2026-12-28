// 归航灯塔. The same grid, roof teeth and lantern as the blueprint. Keep
// written panes in the first draw, all the new stone and iron in the second.
import type { City } from "../../../city/city";
import { strokeWorld } from "../strokes/kit";
import { trimmer } from "../strokes/trim";
import type { Unit } from "../strokes/grid";
import { nearBankZ, stride, waterY, type World } from "../world";
import { addCrane, addTrawler } from "./rigging";
import { builder, turned, BRICK, BAY, CRATE, IRON, LAMP, PAVING, QUAY, ROCK, ROPE, SPACING, TYRE, VENT, type Part } from "./parts";

function warehouse(part: Part, facade: Float32Array, rise: number) {
  const x = facade[0]!, w = facade[4]!, h = facade[5]!, front = facade[2]! + facade[6]! / 2;
  const main = facade[3] === 1, margin = facade[8]!, top = facade[9]!;
  const last = h - top - (facade[7]! - 1) * facade[11]! - facade[13]!;
  const foot = main ? last - 2 : 22;
  const jamb = Math.min(main ? 10 : 4, margin - .5);
  for (const side of [-1, 1]) {
    if (jamb > .6) part(x + side * (w - jamb) / 2, 0, front, jamb, h, 3, BRICK);
    const stack = x + side * w * .28, y = h + rise + (main ? 10 : 6);
    part(stack, h, front - 23, 6, y - h, 6, VENT);
    part(stack, y - 3, front - 23, 9, 3, 9, VENT, 1, .22);
  }
  const frieze = Math.min(top - .5, 13);
  if (frieze > 2) part(x, h - frieze, front, w + 1, frieze, 3.4, BRICK, 1);
  part(x, h - .6, front, w + 4, 2, 5, IRON);
  if (foot > 9) {
    part(x, 0, front + 1, w + 1, foot, 4, BAY, main ? 2 : 1);
    part(x, foot - .9, front + 1, w + 3, 1.6, 5, BRICK);
    for (const s of [-1, 1]) {
      const lx = x + s * (w / 2 - 7);
      part(lx, foot * .65, front + 4, 3, 2.1, 2, LAMP, 3);
      part(lx, foot * .65 + 2.1, front + 4, 5, 1.3, 4, IRON, 1, .55);
    }
  }
}

function docks(batch: number[], cx: number, lens: number) {
  const part = builder(batch);
  // Coping projects over the quay. Set the piles, rings and crates out
  // in the same rhythm as the lights reflected in the water.
  part(cx, -12, -110, 4400, 12, 220, PAVING);
  part(cx, -11, 6, 4400, 12, 14, QUAY);
  part(cx, 1, 7, 4400, 1.6, 14, QUAY, 1);
  for (let i = -8; i < 36; i++) {
    const x = (i + .5) * SPACING;
    part(x, 2, 4, 1.1, 12, 1.1, IRON);
    part(x, 14, 4, 2.8, 3, 2.8, LAMP, 3);
    part(x, 17, 4, 5, 1.5, 5, IRON, 0, .8);
    part(x + 18, -8, 15, 3, 13, 3, IRON);
    part(x + 18, 5, 15, 4.6, 1, 4, IRON);
    part(x + 8, -6, 14, 10, 10, 3, TYRE);
    for (let j = 0; j < (i * i % 5); j++) {
      part(x - 9 - (j % 3) * 7, 2.6 + Math.floor(j / 3) * 6, 5, 6.9, 6, 6, CRATE);
    }
  }
  // Boulders, small at the water's edge and larger behind. Each is one box
  // that the fragment shader carves. They stay below the lighthouse door.
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 26; i++) {
      const a = Math.sin(23 * i + row * 7), b = Math.cos(12 * i + row * 31), c = Math.sin(7 * i - row * 5);
      const x = lens - 92 + i * 17 + 5 * b + (row % 2) * 8, door = Math.abs(x - lens) < 26 ? .48 : 1.1;
      const size = 25 + 7 * a, rise = Math.min(door, .45 + i * .14);
      part(x, -15 + row * 2.4 * rise, 96 - 15 * row + 5 * c, size * 1.3 + 5 * c, size * (.8 + .1 * b) * rise, size, ROCK, i * 1.7 + row * 9.1);
    }
  }
  part(cx, waterY - 2, nearBankZ / 2, 9000, 2, nearBankZ, 11);
  part(cx, -8, nearBankZ + 600, 9000, 10, 1200, PAVING, 1);
  for (let i = -5; i <= 5; i++) {
    const x = cx + 62 + i * 145, z = nearBankZ + 12;
    turned(batch, x, 2, z, 8.5, 8, 1.6);
    turned(batch, x, 3.6, z, 5, 4, 6);
    turned(batch, x, 9.6, z, 5, 7, 1.6);
    turned(batch, x, 11.2, z, 7, 5.4, 1.5);
    if (i % 2) part(x + 19, 2, z + 5, 25, 1.7, 12, ROPE);
  }
}

export const boatAt = (cx: number) => [cx - 216, 592] as const;

export function buildPort(city: City, units: readonly Unit[] = [], pane: string | null = null): World {
  const world = strokeWorld(city, units, pane, trimmer(city, units));
  const from = world.instances, blocks: number[] = [], coast: number[] = [], part = builder(coast);
  // The authored lots precede the generic distant district. Keep their
  // architecture, including all the radial sectors of the lighthouse.
  const lots = city.buildings.filter(b => world.facades.has(b.id));
  let lot = 0;
  for (let i = 0; i < from.length; i += stride) {
    const box = from.subarray(i, i + stride), kind = box[3]!;
    if (kind === 5 || kind === 6) break;
    if (kind === 1 || kind === 2) {
      const b = lots[lot++]!;
      blocks.push(...box);
      if (b.harborRoof?.kind === "warehouse") warehouse(part, box, b.harborRoof.rise);
      if (b.id === "customs") addCrane(part, box[0]! + 12, box[5]! + 10, box[2]! - 36);
    } else if (!(kind === 23 && box[5] === 4)) {
      // The new triangular clerestory takes the place of the little strip light.
      coast.push(...box);
    }
  }
  docks(coast, world.cx, world.beacon!.x);
  addTrawler(builder(coast, true), ...boatAt(world.cx));
  return {
    ...world, instances: new Float32Array([...blocks, ...coast]), shoreStart: blocks.length / stride,
    lampSpacing: SPACING, lampZ: 4, focus: world.indices.get(pane ?? "") ?? -1,
  };
}
