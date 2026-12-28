// The shore either side of the towers: a terraced town, its hills, the
// campanile and the chapel. Laid out on the picture itself: every part is
// given where it appears in the 1672 × 941 study and moved out to its own
// depth along the line of sight, so the composition holds and still turns
// with the camera.
import { BELFRY, CHAPEL, CYPRESS, DORMER, partsTo, POST, SALON, SLATE, SLOPE, STAIRS, STONE, TILE, TREE, URN, VILLA, WALL } from "./parts";

export interface Site { cx: number; plane: number; from: number; to: number; top: number; gaps: number[] }

/** Pixels per unit on the plane of the towers, the study's middle and shore. */
const SCALE = 1.2862, MIDDLE = 836, SHORE = 659, EYE = 120, DISTANCE = 1160;
const random = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export function addVillage(out: number[], site: Site) {
  const { cx, plane } = site, part = partsTo(out);
  /** A box over the picture's rectangle x0…x1 × top…foot, its front at z. */
  const put = (kind: number, x0: number, x1: number, top: number, foot: number, z: number, d: number, value = 0, ...more: number[]) => {
    const k = (DISTANCE + plane - z) / DISTANCE, y = (v: number) => EYE + ((SHORE - v) / SCALE - EYE) * k;
    part(cx + ((x0 + x1) / 2 - MIDDLE) / SCALE * k, y(foot), z - d / 2, (x1 - x0) / SCALE * k, y(top) - y(foot), d, kind, value, ...more);
  };
  /** Right of the towers the study's town starts further out than ours. */
  const right = (x: number) => 1206 + (x - 1255) * 1.117;
  let seed = 1;
  const house = (x0: number, x1: number, ridge: number, eaves: number, foot: number, z: number, cols: number, rows: number, arched = 0, lit = .7) => {
    const d = (x1 - x0) * .6, id = seed++;
    put(VILLA, x0, x1, eaves, foot, z, d, id * 1.37, cols, rows, arched, lit);
    put(WALL, x0 - 3, x1 + 3, foot, foot + 30, z + 2, d + 4, id * 2.1);
    const over = 3 + (x1 - x0) * .03;
    put(TILE, x0 - over, x1 + over, eaves - 2.4, eaves + .6, z + 3, d + 6, .5);
    put(TILE, x0 - over, x1 + over, ridge, eaves - 2.4, z + 3, d + 6, 1, .5, .92);
    if (id % 3 !== 1) { const c = x0 + (x1 - x0) * (.22 + .5 * random(id)); put(STONE, c - 5, c + 5, ridge - 9, eaves - 4, z - d * .35, 7, .8); }
  };
  const cypress = (x: number, top: number, foot: number, z: number) => put(CYPRESS, x - (foot - top) * .075 - 2, x + (foot - top) * .075 + 2, top, foot + 6, z, .1, seed++ * 1.7);
  const tree = (x0: number, x1: number, top: number, foot: number, z: number, bloom = 0) => put(TREE, x0, x1, top, foot, z, .1, seed++ * 2.3, bloom);
  const lamp = (x: number, top: number, foot: number, z: number) => put(POST, x - 5, x + 5, top, foot, z, .1);
  /** A ridge of trees through four heights, as fractions of its rectangle. */
  const slope = (x0: number, x1: number, top: number, foot: number, z: number, ...line: number[]) => put(SLOPE, x0, x1, top, foot, z, .1, seed++ * 3.1, ...line);
  const wall = (x0: number, x1: number, top: number, foot: number, z: number, arches = 0, radius = 13, spring = 22) => {
    put(WALL, x0, x1, top, foot, z, 30, seed++ * 1.9, arches, radius, spring);
    put(STONE, x0 - 1, x1 + 1, top - 3, top + 1.2, z + 1.5, 32, 1.25);
  };

  // --- Left -----------------------------------------------------------------
  slope(-260, 470, 318, 640, -430, .5, .86, .96, .93);
  slope(-260, 330, 380, 640, -262, .92, .98, .62, .5);
  slope(-260, 420, 425, 660, -118, .8, .7, .66, .74);
  put(BELFRY, 340, 412, 98, 352, -400, .1);
  house(320, 406, 318, 338, 372, -395, 3, 1, 1, 1);
  house(143, 258, 331, 353, 398, -300, 4, 1, 0, .8);
  house(112, 176, 361, 376, 400, -285, 3, 1);
  house(128, 190, 394, 407, 428, -240, 3, 1);
  house(230, 322, 362, 385, 446, -232, 3, 2, 0, .55);
  house(297, 398, 397, 419, 465, -190, 2, 1, 1, 1);
  house(-8, 92, 397, 431, 480, -170, 3, 1, 1, 1);
  house(-120, -30, 380, 408, 470, -180, 3, 1);
  house(248, 304, 446, 459, 500, -160, 2, 1);
  house(86, 196, 462, 497, 545, -100, 4, 1);
  house(294, 398, 476, 501, 552, -95, 4, 1, 0, .8);
  for (const [x, top, foot, z] of [
    [14, 232, 412, -270], [36, 205, 414, -262], [57, 237, 412, -272], [80, 293, 418, -258], [-30, 220, 410, -268], [-62, 262, 410, -268], [-110, 240, 400, -275],
    [262, 276, 366, -395], [280, 272, 366, -398], [296, 248, 366, -390], [226, 283, 335, -420], [143, 316, 354, -420], [172, 306, 340, -425], [189, 300, 342, -426], [205, 296, 340, -424], [313, 290, 350, -425],
    [218, 345, 408, -240], [189, 361, 404, -255], [128, 404, 470, -165], [310, 548, 646, -30], [331, 553, 646, -32],
  ] as const) cypress(x, top, foot, z);
  tree(188, 262, 398, 480, -205); tree(96, 176, 415, 470, -180); tree(-20, 100, 470, 520, -140); tree(246, 330, 440, 480, -200);
  tree(310, 400, 345, 408, -330, .3); tree(195, 270, 470, 560, -120); tree(300, 402, 455, 482, -150);
  tree(-60, 70, 488, 606, -62, .25); tree(186, 262, 505, 566, -80); tree(236, 300, 488, 540, -90);
  tree(52, 232, 484, 548, -58, .95); tree(-40, 60, 510, 590, -46, .12); tree(318, 404, 545, 632, -34, .85); tree(-60, 40, 596, 656, -20, .15); tree(180, 262, 548, 606, -50, .1);
  wall(76, 208, 520, 606, -64, 2, 17, 24);
  wall(-300, 196, 597, 657, -40, 7, 12, 17); wall(232, 398, 603, 657, -38, 3, 12, 17);
  put(STAIRS, 194, 290, 520, 657, -34, .1, 1);
  lamp(218, 562, 610, -30); lamp(272, 505, 552, -60); lamp(40, 626, 656, -16); lamp(72, 624, 656, -16); lamp(350, 616, 656, -16); lamp(300, 500, 552, -80); lamp(-60, 624, 656, -16);
  lamp(228, 424, 470, -170); lamp(166, 446, 480, -150);

  // The narrow house that leans on the first tower.
  const z = plane - 16, w = 53, x = site.from - w / 2 + 1, top = site.top - 27;
  part(x, 0, z - 24, w - 1, top, 48, STONE, .7);
  part(x, 43, z + .8, w - 9, top - 43 - 11, 2, SALON, 21, 4, 7.3);
  for (const s of [-1, 1]) part(x + s * (w / 2 - 3.6), 41, z + 1, 8, top - 41 - 9, 3, STONE, 2);
  part(x, 0, z + 1, w + .5, 41, 3, WALL, 77, 1, 11, 18);
  part(x, 40.4, z + 1.4, w + 3, 2, 4.8, STONE, 1.25);
  part(x, top - 10, z + 1, w, 8.6, 3, STONE, 3);
  part(x, top - 2, z - 22, w + 5, 2.8, 54, STONE, 1.4);
  part(x, top + .8, z - 22, w + 2, 34, 50, SLATE, 1, .3, .6);
  for (const s of [-1, 1]) part(x + s * 10, top - 1, z + 3, 11.6, 17.5, .1, DORMER, 0, 3.3 + s);
  for (const s of [-1, 1]) { part(x + s * 17 + 4, top + 12, z - 24, 9, 36, 8, STONE, 4); part(x + s * 17 + 4, top + 48, z - 24, 12, 2, 11, STONE, 1.35); }

  // --- Right ----------------------------------------------------------------
  const r = right;
  slope(r(1240), r(1980), 300, 640, -560, .42, .66, .93, 1);
  slope(r(1240), r(1960), 402, 640, -330, .4, .62, .9, 1);
  slope(r(1225), r(1960), 452, 660, -140, .42, .5, .74, .96);
  put(CHAPEL, r(1534), r(1582), 322, 394, -545, .1);
  house(r(1498), r(1540), 374, 382, 400, -540, 3, 1, 0, 1); house(r(1578), r(1622), 356, 366, 396, -535, 3, 1, 0, 1);
  house(r(1616), r(1660), 330, 340, 372, -540, 2, 1, 0, 1); house(r(1642), r(1692), 312, 322, 350, -545, 2, 1); house(r(1700), r(1760), 300, 314, 350, -545, 2, 1);
  house(r(1568), r(1622), 414, 430, 470, -300, 2, 2); house(r(1376), r(1430), 474, 486, 520, -300, 3, 1, 0, 1); house(r(1418), r(1496), 464, 478, 516, -290, 3, 1, 0, .9);
  house(r(1262), r(1322), 488, 503, 552, -210, 3, 1, 0, .9); house(r(1318), r(1372), 494, 506, 540, -250, 3, 1);
  house(r(1420), r(1534), 497, 520, 562, -170, 4, 1, 0, .7); house(r(1536), r(1652), 460, 486, 552, -180, 4, 2, 0, .5);
  house(r(1308), r(1436), 525, 548, 590, -100, 3, 1, 1, 1); house(r(1612), r(1720), 480, 504, 556, -110, 4, 1, 1, .9);
  house(r(1740), r(1850), 440, 470, 560, -130, 4, 2);
  // A hamlet in the valley behind them.
  for (const [x, y] of [[1312, 448], [1334, 440], [1352, 444], [1378, 432], [1402, 436], [1428, 428], [1452, 434]] as const) house(r(x), r(x + 17), y - 7, y - 3, y + 8, -420, 2, 1, 0, 1);
  for (const [px, t, f, d] of [
    [1256, 398, 560, -170], [1274, 408, 552, -175], [1291, 444, 552, -172], [1244, 440, 560, -170], [1514, 416, 508, -215], [1532, 410, 508, -217], [1644, 345, 482, -205], [1624, 386, 480, -206], [1666, 372, 480, -207],
    [1393, 393, 440, -420], [1407, 397, 440, -420], [1379, 408, 440, -422], [1445, 364, 412, -440], [1457, 366, 412, -440], [1473, 372, 412, -440], [1502, 355, 392, -550], [1612, 318, 352, -552], [1624, 312, 352, -552], [1640, 302, 340, -552], [1586, 500, 556, -165], [1720, 330, 470, -200], [1752, 300, 460, -200],
  ] as const) cypress(r(px), t, f, d);
  tree(r(1240), r(1330), 535, 600, -92, .12); tree(r(1430), r(1500), 536, 590, -120); tree(r(1500), r(1600), 520, 580, -110); tree(r(1560), r(1680), 440, 500, -190); tree(r(1330), r(1420), 440, 500, -300);
  tree(r(1470), r(1560), 440, 490, -260); tree(r(1250), r(1420), 556, 606, -52, .75); tree(r(1376), r(1424), 574, 640, -36, .95); tree(r(1440), r(1520), 552, 604, -60, .9); tree(r(1536), r(1604), 560, 626, -44, .95);
  tree(r(1590), r(1760), 548, 610, -50, .4); tree(r(1636), r(1740), 580, 658, -20, .1); tree(r(1256), r(1310), 588, 612, -36, .2); tree(r(1480), r(1530), 588, 640, -34, .1);
  wall(r(1236), r(1446), 598, 657, -40, 4, 13, 18); wall(r(1494), r(1800), 582, 657, -40, 5, 13, 24);
  put(STAIRS, r(1424), r(1510), 590, 657, -36, .1, -1);
  lamp(r(1487), 596, 640, -30); lamp(r(1440), 620, 656, -16); lamp(r(1530), 624, 656, -16); lamp(r(1280), 622, 656, -16); lamp(r(1452), 540, 580, -90); lamp(r(1600), 545, 580, -90);

  // --- The quay before the whole town, and what stands on it ------------------
  part(cx, -9, -7, 4000, 9, 14, WALL, 5);
  part(cx, -.6, -6.6, 4000, 1.3, 15, STONE, 1.1);
  part(site.to + 5.5, 0, plane - 30, 9, 44, 40, STONE, .6);
  for (const g of [...site.gaps, site.from - 2, site.to + 4]) {
    part(g, 0, plane - 60, 12, 200, 4, STONE, .22);
    for (const s of [-1, 1]) part(g + s * 5.4, .6, plane + 6.4, 8.4, 15, .1, URN, g + s, .8);
  }
}
