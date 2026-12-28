export const IRON = 60, BRICK = 61, BAY = 62, VENT = 63, ROCK = 64, QUAY = 65, LAMP = 66,
  CRATE = 67, TYRE = 68, PAVING = 69, HULL = 70, CABIN = 71, GLASS = 72, STAY = 73, NET = 74, BUOY = 75, ROPE = 76, CASTING = 77;
export const SPACING = 52;

/** A box with its origin at the middle of the lower face. Last four
 *  parameters are the harbour vertex shader's taper, offset and slope and
 *  its fourth grid value, which only HULL uses (see ./shaders). */
export function builder(batch: number[], afloat = false) {
  return (x: number, base: number, z: number, w: number, h: number, d: number,
    kind: number, tone = 0, taper = 0, offset = 0, slope = 0, last = 0) => {
    // windowInfo.x is free on these parts. Mark the entire trawler so
    // moving it cannot accidentally leave a lamp or a stay behind.
    batch.push(x, base + h / 2, z, kind, w, h, d, tone, taper, offset, slope, last, Number(afloat), 0, 0, 0);
  };
}
export type Part = ReturnType<typeof builder>;

/** A round casting in ten closed sectors, as ../harbor.ts builds the lantern.
 *  `r` and `top`: radius at the foot and at the head. */
export function turned(batch: number[], x: number, base: number, z: number, r: number, top: number, h: number) {
  const n = 10, half = Math.PI / n;
  for (let i = 0; i < n; i++) {
    const a = 2 * half * i;
    batch.push(x, base + h / 2, z, CASTING, 2 * r, h, 2 * r, 0, Math.sin(a), Math.cos(a), top / r, 1, 0, 0, Math.sin(half), Math.cos(half));
  }
}
