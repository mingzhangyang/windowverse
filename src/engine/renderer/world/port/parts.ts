export const IRON = 60, BRICK = 61, BAY = 62, VENT = 63, ROCK = 64, QUAY = 65, LAMP = 66,
  CRATE = 67, TYRE = 68, PAVING = 69, HULL = 70, CABIN = 71, GLASS = 72, STAY = 73;
export const SPACING = 52;

/** A box with its origin at the middle of the lower face. Last three
 *  parameters are the harbour vertex shader's taper, offset and slope. */
export function builder(batch: number[], afloat = false) {
  return (x: number, base: number, z: number, w: number, h: number, d: number,
    kind: number, tone = 0, taper = 0, offset = 0, slope = 0) => {
    // windowInfo.x is free on these parts. Mark the entire trawler so
    // moving it cannot accidentally leave a lamp or a stay behind.
    batch.push(x, base + h / 2, z, kind, w, h, d, tone, taper, offset, slope, 0, Number(afloat), 0, 0, 0);
  };
}
export type Part = ReturnType<typeof builder>;
