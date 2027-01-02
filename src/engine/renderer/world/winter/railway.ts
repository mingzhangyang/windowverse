// 雪岸夜车's railway for the snowbound preview: a snowy bank with two tracks
// and the night train, larger and closer to life than ../train.ts but on the
// same clock and the same line.
import { mulberry32 } from "../../../city/city";
import { addShrub, BANK, COACH, partsTo } from "./town";

const SNOW = 14, METAL = 15, GLASS = 16, CABIN = 18;
const railY = 20, scale = .74;

export function addRailway(out: number[], cx: number, nearBankZ: number): void {
  const part = partsTo(out), rnd = mulberry32("winter-railway"), far = nearBankZ - 18, near = far + 15;
  // One bed for both tracks, then the slope and the field down to the camera.
  part(cx, -8, far + 10, 9000, railY - .6 + 8, 42, BANK);
  part(cx, -8.4, far + 31, 9000, railY + 7.8, 84, BANK, 0, 0, .96);
  part(cx, -8, nearBankZ + 600, 9000, 9.4, 1200, BANK, 2);
  for (const z of [far, near]) for (const s of [-1, 1]) {
    part(cx, railY - .9, z + s * 2.9, 9000, .9, .4, METAL);
    part(cx, railY, z + s * 2.9, 9000, .22, .6, GLASS);
  }
  for (let i = -26; i <= 26; i++) if (rnd() > .3) {
    const x = cx + i * 17 + 12 * rnd(), size = 2.2 + 2.6 * rnd() ** 2;
    addShrub(out, x, railY - .8, near + 5 + 5 * rnd(), size, 200 + i, 5 + (i & 1) * 3);
  }
  // Dry grass on the field, which only the tall frames show.
  for (let i = 0; i < 40; i++) {
    const z = nearBankZ + 36 + 190 * rnd() ** 1.6, x = cx + (rnd() - .5) * 2 * 330;
    addShrub(out, x, 1, z, 2.6 + 4.4 * rnd() ** 2, 400 + i, i % 4 ? 5 : 9);
  }
  for (const [x, size] of [[172, 20], [-196, 7], [60, 7]] as const) addShrub(out, cx + x, railY - 2, near + 9, size, 300 + size, 11);

  for (let i = 0; i < 3; i++) {
    const right = 132 - 88 * i;
    /** x from the train's middle, y from the rail, z from the track's centre. */
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, kind: number, value = 0, taperX = 0, taperZ = 0) =>
      part(cx + (right + x) * scale, railY + y * scale, far + z * scale, w * scale, h * scale, d * scale, kind, value, taperX, taperZ, 0, 0, 1);
    // Coach sides carry their number; the first one has the driver's cab.
    out.push(cx + (right - 42) * scale, railY + 11.4 * scale, far, COACH, 84 * scale, 16.6 * scale, 13 * scale, i, 0, 0, 0, 0, 1, 0, 0, 0);
    box(-42, 19.7, 0, 84.6, .8, 13.8, METAL);
    box(-42, 20.4, 0, 83, 2.2, 12.6, METAL, 0, .02, .5);
    box(-42, 21, 0, 82, 2.1, 12, SNOW, 1.1, .03, .55);
    box(-42, 22.4, 0, 62, 1.4, 4.6, METAL, 0, .02, .2);
    box(-42, 23.6, 0, 61, .9, 4.4, SNOW, 1.1, .02, .3);
    for (const x of [-70, -14]) {
      box(x, .4, 0, 17, 3.2, 10, METAL);
      for (const e of [-5, 5]) box(x + e, 0, 5.2, 4.4, 4.4, .8, METAL);
    }
    box(-42, 1.8, 0, 30, 2.4, 8, METAL);
    if (i < 2) box(-86, 4, 0, 4.4, 14, 9, METAL);
    if (i === 0) {
      for (const s of [-1, 1]) box(.6, 5.4, 4 * s, 1.2, 2.6, 2.6, CABIN, 3);
      box(.5, 12, 0, .6, 5.6, 9.6, GLASS);
      box(1, 1.6, 0, 2, 2, 11, METAL);
    } else if (i === 2) for (const s of [-1, 1]) box(-84.4, 5.4, 4 * s, .8, 1.8, 1.8, CABIN, -1);
  }
}
