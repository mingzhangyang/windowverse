// What 霓虹天轨's rain-plaza preview is made of. The number of a kind tells the
// vertex stage how to shape it: 60–69 lean or slope, 80 and above are cards
// that face the square, all others are plain boxes.
export const CONCRETE = 60, METAL = 61, LINE = 62, PAVILION = 63;
export const BLOCK = 70, SHOPS = 71, PAVEMENT = 72, LANTERN = 73, BALCONY = 74;
export const SIGN = 80, MAST = 81, LAMP = 83, WALKER = 84, TREE = 85, UMBRELLA = 86;
/** Lies flat on the wet stone: a walker upside down. */
export const DOUBLE = 90;
/** Lies flat too: the light a lantern draws out over the stone. */
export const STREAK = 91;
/** The rows of lanterns: z of the farthest and the way to the next. */
export const ROW = { from: 88, step: 84 } as const;
/** Colours of a LINE. */
export const CYAN = 0, PINK = 1, GOLD = 2, VIOLET = 3;
export const CAR = 50;
/** The square itself, drawn by the last pass. */
export const RIVER = 11;

/** x and z of the middle, y of the foot, size, kind, a value of its own, and
 *  eight more numbers that each material reads its own way. For kinds 60–69
 *  the first three are taper across, taper in depth and the pitch of the top. */
export type Part = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value?: number, ...more: number[]) => void;
export const partsTo = (out: number[]): Part => (x, base, z, w, h, d, kind, value = 0, ...more) => {
  out.push(x, base + h / 2, z, kind, w, h, d, value);
  for (let i = 0; i < 8; i++) out.push(more[i] ?? 0);
};
