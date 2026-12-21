// The production winterTrain drawing uses 88 units per coach. At this
// distance from the fixed eye, one design unit spans ~1.35 px at 1280×720.

const unit = 0.52;

const railY = 20;

/** Same phase, overscan and 13.5 s crossing as winterTrain. Make the
 *  crossing independent of aspect and camera, measured along the tracks.
 *  Offset is for the midpoint of the 264-unit train including couplers. */
export function trainOffset(ms: number, reduced: boolean, span: number): number {
  const width = span * 0.87;
  const half = 132 * unit;
  const period = 1.4 * width + 2 * half;
  const phase = width * 0.64 + half + (reduced ? 0 : ms) * width / 13500;
  return phase % period - width * 0.7 - half;
}

/** A snow-covered embankment and a single static batch. pane.x, unused
 *  by these materials, selects the moving instances in the vertex shader. */
export function addTrain(boxes: number[], cx: number, span: number, nearBankZ: number): void {
  const railZ = nearBankZ - 18;
  function track(y: number, z: number, h: number, d: number, kind: number) {
    boxes.push(cx, y, railZ + z, kind, 8 * span, h, d, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  track(5, 11, 26, 40, 12);
  track(18.4, 11, 0.8, 40.2, 14);
  track(18.92, 0, 0.28, 7, 15);
  for (const side of [-1, 1]) {
    track(19.5, 2.2 * side, 1, 0.24, 15);
    track(19.92, 2.2 * side, 0.16, 0.44, 16);
  }

  for (let i = 0; i < 3; i++) {
    const right = 132 - 88 * i;
    // x from the right end, y from rail level, z from track centre.
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, kind: number, value = 0) =>
      boxes.push(cx + (right + x) * unit, railY + y * unit, railZ + z * unit, kind,
        w * unit, h * unit, d * unit, value, 0, 0, 0, 0, 1, 0, 0, 0);

    box(-42, 11.5, 0, 84, 17, 13, 17);
    box(-42, 7, 0, 84.1, 6, 13.2, 17, 1);
    box(-42, 9, 0, 84.2, 0.7, 13.3, 14);
    box(-42, 20.5, 0, 83, 1, 12, 15);
    box(-42, 21.5, 0, 82, 1, 11.6, 14);
    for (const x of [-70, -14]) {
      box(x, 2, 0, 12, 4, 10, 15);
      box(x, 22, 0, 9, 1.2, 6, 15);
    }
    if (i < 2) {
      box(-86, 11, 0, 4, 14, 8, 15);
      box(-86, 11, 0, 1.4, 14.4, 8.4, 19);
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 9; j++) {
        const x = -77 + 9 * j;
        const door = j === 1 || j === 7;
        if (door) {
          box(x, 11, 6.68 * side, 7, 15, 0.4, 19);
          box(x, 3.4, 6.8 * side, 7, 0.5, 1, 15);
        }
        box(x, 14, (door ? 6.91 : 6.53) * side, door ? 4 : 6, 6, 0.16, 18,
          (i + j) % 4 ? 1 : 0.34);
      }
      if (i !== 1) {
        const end = i === 0 ? 0.16 : -84.16;
        box(end, 14, 3 * side, 0.4, 6, 5, 16);
        box(end, 7, 4 * side, 0.8, 2, 2, 18, i === 0 ? 3 : -1);
      }
    }
  }
}
