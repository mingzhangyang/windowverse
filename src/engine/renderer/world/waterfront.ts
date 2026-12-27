// The four towers share a raised residential grid. The bottom floors, gardens
// and quayside houses occupy the space below the lowest addressable window.
import { mulberry32 } from "../../city/city";
import type { Facade } from "./world";

export const rowScale = .74;
export const podiumHeight = 139;
export const ferryStart = 389, ferryDepth = 237;
/** Wrap well outside the camera, including the boat's wake. */
export function ferryOffsetAt(ms: number) {
  return 1400 - ((1400 + ms * .006) % 2800);
}
export function crownHeight(id: string) {
  return id === "west-hall" ? 96 : id === "gallery" ? 32 : id === "atrium" ? 22 : 55;
}

// 43 limestone, 44 recessed apartment bays, 45 slate, 46 crown, 47 glass rail.
// 53–55 travel together in the street pass, with the same clock as the wake.
function builder(out: number[], seed: string) {
  const rnd = mulberry32(seed);
  function box(x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value = 0, taper = 0) {
    out.push(x, base + h * .5, z, kind, w, h, d, value, taper, 0, 0, 0, 0, 0, 0, 0);
  }
  function tree(x: number, base: number, z: number, size: number) {
    box(x, base, z, size * .045, size * .68, 1.1, 45);
    for (let j = 0; j < 8; ++j) {
      const a = j * 2.4, r = size * Math.sqrt(j) * .12, l = size * (.45 + rnd() * .29);
      box(x + Math.cos(a) * r, base + size * .68 + Math.sin(a) * r * .7 - l * .44,
        z + j * .19, l, l * .92, .16, 8, rnd() * 19);
    }
  }
  return { box, tree, rnd };
}

export function addResidences(batch: number[], id: string, f: Facade, w: number, d: number) {
  const { box, tree, rnd } = builder(batch, id);
  const x = f.left + w / 2, front = f.z, z = front - d / 2, h = f.top;
  const deco = id === "west-hall", horizontal = id === "gallery", stone = id === "atrium";
  const rise = crownHeight(id);
  // Stone jambs fit in the blind margins. Intermediate ribs align with
  // the *gaps*, even when the glyph density changes.
  for (const s of [-1, 1]) {
    const jamb = x + s * (w / 2 + 1.6);
    box(jamb, 0, front, 8, h + 3, 9, 43, .7);
    box(jamb + s * 3, 0, front + 4, 1.6, h + 4, 2.4, 43, 1.2);
  }
  const bays = horizontal ? 3 : stone ? 6 : 5;
  for (let i = 1; i < bays; i++) {
    const col = Math.round(f.cols * i / bays);
    const at = f.left + f.ox + (col - .5) * f.pitchX + f.paneW / 2;
    const width = (f.pitchX - f.paneW) * .83;
    box(at, 0, front + .23, width, h, .9, 43, horizontal ? .37 : 1.2);
  }
  for (let r = 1; r < f.rows; r += horizontal ? 2 : 4) {
    const y = h - f.oy - (r - .5) * f.pitchY - f.paneH / 2;
    box(x, y - .48, front, w - 7, .96, .84, 43, horizontal ? .65 : .24);
  }
  box(x, 0, front, w - 5, podiumHeight + 1, .38, 44, rnd());
  // Two rows of balconies below the grid.
  for (const y of [podiumHeight - 38, podiumHeight - 10]) {
    for (const s of [-1, 1]) {
      box(x + s * w * .31, y, front + 2, w * .31, 1.8, 5, 45, .54);
      box(x + s * w * .31, y + 1.8, front + 4, w * .31, 3.3, 1, 47);
    }
  }
  box(x, h, z, w + 5, 3.6, d + 4, 45, .65);
  box(x, h + 3, front - 4, w - 5, 5, 1, 47);
  for (const s of [-1, 1]) for (let j = 0; j < 5; j++)
    tree(x + s * (w * .46 - j * 5), h + 3, front - 8 - j, 7 + rnd() * 12);

  if (deco) {
    // A stepped lantern, with independent lit fins and a dark outer reveal.
    for (let i = 0; i < 4; i++) {
      const width = w * [.8, .6, .41, .19][i]!, y = h + i * 23;
      box(x, y, front - 30, width, 24, 22, i < 2 ? 44 : 46, i);
      if (i > 1) for (let j = -2; j <= 2; j++)
        box(x + j * width * .165, y, front - 18, 1.6, 24, 3, 43, .44);
      box(x, y + 23, front - 30, width + 3, 2, 24, 45);
      for (const s of [-1, 1]) {
        const fin = x + s * (width * .5 - 5);
        box(fin, h - 2, front - 15, 9, 29 + i * 23, 12, 43, 1.2);
        box(fin - s * 4, h, front - 8, 1.5, 25 + i * 23, 2, 46, 1);
      }
    }
  } else {
    const side = horizontal ? -1 : 1;
    for (const s of [-1, 1]) {
      const a = x + s * w * .204, b = rise * (s === side ? 1 : .59);
      const width = w * (s === side ? .43 : .39);
      box(a, h + 3, z, width, b - 3, d * .71, 44, rnd());
      box(a, h + 5, front - 14, width * .69, 8, 1.7, 10, rnd() * .32);
      box(a, h + b, z, width + 9, 3, d * .82, 45, .9);
      box(a, h + b - 1, front - d * .14, width, 1, 2, 4, .09);
      for (const j of [-1, 0, 1])
        box(a + j * width * .42, h + 2, front - 12, stone ? 8 : 3, b - 1, 6, 43, .6);
    }
    if (stone) for (const s of [-1, 1])
      box(x + s * w * .28, h - 4, front - 5, 16, rise + 4, 15, 43, .23);
  }
}

export function addWaterfront(batch: number[], cx: number, plane: number) {
  const { box, tree, rnd } = builder(batch, "gold:riverfront");
  // Behind the towers, cool apartment blocks break up the gaps between them.
  for (let i = -32; i <= 32; i++) {
    const x = cx + 34 * i, height = 152 + rnd() * 210;
    batch.push(x, height / 2, -580 - rnd() * 340, 5, 25 + 25 * rnd(), height, 64, 0,
      4.2, .38, 0, rnd(), 0, 0, 0, 0);
  }
  for (let i = -14; i <= 14; i++) {
    const x = cx + i * 72, height = 108 + rnd() * 170;
    batch.push(x, height / 2, -210 - rnd() * 110, 5, 38 + 32 * rnd(), height, 64, 0,
      5, .31, 0, rnd(), 0, 0, 0, 0);
  }
  for (let i = -17; i <= 17; i++) tree(cx + i * 48 + rnd() * 12, 0, plane + 3, 54 + rnd() * 49);
  for (let i = -8; i <= 8; i++) {
    const x = cx + i * 96 + rnd() * 19, h = 52 + rnd() * 30, w = 64 + rnd() * 29;
    box(x, 0, -10, w, h, 7, 44, rnd());
    if (i % 3 !== 0) box(x, 0, -5, w * .54, 12, 3, 10, .23);
    box(x, h, -10, w + 9, 13, 10, 45, .7, .76);
    box(x, h - 1, -10, w + 8, 2, 10, 45);
    for (const s of [-1, 1]) {
      box(x + s * w * .36, 0, -6, 4, h, 1.5, 43, .25);
      box(x, h * .5 + s * h * .19, -6, w + 1, 2, 1.8, 45);
    }
  }
  for (let i = -20; i <= 20; i++) tree(cx + i * 39 + rnd() * 19, 0, -4, 26 + rnd() * 34);
  // Keep the lower edge irregular without covering the lamp line.
  for (let i = -11; i <= 11; i++) {
    const x = cx + i * 63 + rnd() * 17;
    tree(x, 0, -3, 17 + rnd() * 25);
  }
  // Timber jetty, a shelter, railings and mooring piles.
  const pier = cx + 493;
  box(pier, 2, 35, 160, 3, 28, 45);
  for (let i = -6; i <= 6; i++) {
    box(pier + i * 13, -7, 49, 2, 18, 2, 43, .55);
    if (i % 3 === 0) box(pier + i * 13, 11, 49, 1.6, 1.4, 1.6, 4, 1.5);
  }
  box(pier, 10, 49, 158, 1, 1, 43, .55);
  for (const i of [-1, 0, 1]) box(pier + i * 26, 5, 46, 2, 24, 2, 43, 1);
  box(pier, 28, 35, 65, 7, 29, 45, .9, .33);
  box(pier, 26, 35, 57, 1.4, 25, 4, 1);
  // Ferry. Positions are relative to the same centre used in the water shader.
  const hull = cx + ferryStart;
  box(hull, -7, ferryDepth, 93, 7, 19, 53, 0, -.14);
  for (const i of [-1, 0, 1]) box(hull - 6 + i * 27, -4, ferryDepth + 10, 4, 5, 2, 53);
  box(hull + 2, 15, ferryDepth, 16, 2, 6, 53, .26);
  box(hull + 21, 15, ferryDepth, 3, 6, 3, 53, .18);
  box(hull + 3, 0, ferryDepth, 78, 13, 17, 54);
  box(hull + 3, 13, ferryDepth, 83, 2.1, 20, 53, .55);
  box(hull - 21, 15, ferryDepth, 1.3, 10, 1, 53);
  box(hull - 21, 25, ferryDepth, 1.5, 1.6, 1.5, 55);
}
