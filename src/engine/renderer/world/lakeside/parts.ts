// What 月落长阶's lakeside preview is made of. The number of a kind tells the
// vertex stage how to shape it: 60–69 narrow towards the top, 80 and above
// are cards that face the lake, all others are plain boxes.
export const STONE = 60, SLATE = 61, TILE = 62;
export const SALON = 70, ARCADE = 71, VILLA = 72, WALL = 73, PAVING = 74, PILLAR = 75;
export const DORMER = 80, CREST = 81, BALUSTRADE = 82, TREE = 83, CYPRESS = 84, SLOPE = 85, BELFRY = 86, CHAPEL = 87,
  STAIRS = 88, POST = 89, RAILING = 90, LANTERN = 91, BENCH = 92, FLOWERS = 93, URN = 94;
export const RIVER = 11;

/** x and z of the middle, y of the foot, size, kind, a value of its own, and
 *  eight more numbers that each material reads its own way. For the tapered
 *  kinds the first two say how far the top closes in, across and in depth. */
export type Part = (x: number, base: number, z: number, w: number, h: number, d: number, kind: number, value?: number, ...more: number[]) => void;
export const partsTo = (out: number[]): Part => (x, base, z, w, h, d, kind, value = 0, ...more) => {
  out.push(x, base + h / 2, z, kind, w, h, d, value);
  for (let i = 0; i < 8; i++) out.push(more[i] ?? 0);
};
