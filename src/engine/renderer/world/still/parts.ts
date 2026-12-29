// What 静夜留白's lake preview is made of. The number of a kind tells the
// vertex stage (./shaders.ts) how to shape it.
/** Boxes of cast concrete; the shaft has the one window in it. */
export const CONCRETE = 60, SHAFT = 61;
/** A limb of the tree, from one point to another. */
export const BRANCH = 63;
/** A card that faces the camera: the paper boat. */
export const BOAT = 80;
export const RIVER = 11;
/** Added to a kind: the same thing upside down in the lake. */
export const TWIN = 100;

/** x and z of the middle, y of the foot, size, kind, a value of its own, and
 *  eight more numbers that each material reads its own way. The last two move
 *  it in a narrow frame, across and in depth. */
export type Part = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value?: number, ...more: number[]) => void;
export const partsTo = (out: number[]): Part => (x, base, z, w, h, d, kind, value = 0, ...more) => {
  out.push(x, base + h / 2, z, kind, w, h, d, value);
  for (let i = 0; i < 8; i++) out.push(more[i] ?? 0);
};
