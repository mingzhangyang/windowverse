// 夜色油画 · an oil painting of an old town after rain. Broad strokes of
// teal and violet for the sky, tall houses each in its own colour, lamps and
// lit rooms in ochre, trees holding their last gold leaves, and a wet square
// that carries every light down towards the viewer.
import { mulberry32 } from "../../city/city";
import { Board, dab, hatch, hex, march, mix, pick, ramp, scatter, vary, type Dice, type Rand, type Rgb } from "./board";
import { roofline, type House, type Town } from "./town";
import type { Scene } from "./scene";

const SKY = [
  [0, hex("#0b2740")], [0.3, hex("#10445c")], [0.55, hex("#1c6b78")], [0.78, hex("#4b8f86")], [0.92, hex("#b79a63")], [1, hex("#e0a35a")],
] as const;
const SKY_TOUCH = [hex("#27336b"), hex("#3a3f7d"), hex("#0d5a6a"), hex("#2f8a8c"), hex("#123257")];
const CLOUD = [hex("#5fa79f"), hex("#8fbfae"), hex("#7a7fae"), hex("#c9b98c")];
/** Wall and shade of each house. */
const WALLS: readonly (readonly [Rgb, Rgb])[] = [
  ["#1f5563", "#123a4a"], ["#3b3d6b", "#262a52"], ["#6b4038", "#43283a"], ["#2c5a4e", "#173f42"],
  ["#74583a", "#4a3b3c"], ["#4a3659", "#2d2648"], ["#2a4a72", "#1a2f55"],
].map(([a, b]) => [hex(a!), hex(b!)] as const);
/** The houses behind the writing keep to deep colours so the light can sing. */
const DEEP: readonly (readonly [Rgb, Rgb])[] = [
  ["#1a3f50", "#0f2a3c"], ["#30305a", "#1e2142"], ["#1d4346", "#10303a"], ["#4a2f3c", "#2e2034"],
].map(([a, b]) => [hex(a!), hex(b!)] as const);
const ROOFS = [hex("#3a2a3a"), hex("#20304a"), hex("#4c3230"), hex("#1b3a44")];
const LAMP = [hex("#ffd98a"), hex("#ffb44d"), hex("#f08a35")] as const;
const LEAF = [hex("#f4b33f"), hex("#e78a2b"), hex("#ffd267"), hex("#c9551f"), hex("#a33a22"), hex("#d9a441"), hex("#8c7a35")];
const DARK = hex("#0c1a26"), BARK = hex("#1d1a24"), BARK_LIT = hex("#6b4a3a");

/** Smooth seeded noise, −1 … 1. */
function noise(seed: string) {
  const r = mulberry32(seed), a = Array.from({ length: 8 }, () => [1.2 + r() * 5, 1.2 + r() * 5, r() * 6.283, 0.5 + r()] as const);
  const sum = a.reduce((s, k) => s + k[3], 0);
  return (x: number, y: number) => a.reduce((s, [fx, fy, p, k], i) => s + Math.sin(x * fx * (i & 1 ? -1 : 1) + y * fy + p) * k, 0) / sum * 1.7;
}

export function paintOil(b: Board, t: Town, rand: Dice): Scene {
  const { W, H, u, horizon: hz, seed } = t;
  // Strokes that begin outside the board reach into it.
  const reach = 150 * u, x0 = b.x0 - reach, x1 = b.x0 + b.w + reach, y0 = b.y0 - reach, y1 = b.y0 + b.h + reach, takes = (x: number, y: number) => b.takes(x, y, reach);
  const wind = noise(`${seed}|oil-wind`), cloud = noise(`${seed}|oil-cloud`);
  const lean = (x: number, y: number) => -0.42 + wind(x / H, y / H * 1.6) * 0.75;
  const skyAt = (x: number, y: number) => ramp(SKY, y / hz + cloud(x / H * 0.7, y / H) * 0.07);

  // --- the sky, from broad to fine -------------------------------------
  b.fill(hex("#5b4a4a"));
  scatter(rand, x0, y0, x1, hz + 20 * u, 40 * u, (x, y) =>
    dab(b, x, y, (120 + rand() * 90) * u, (48 + rand() * 18) * u, lean(x, y), 0.08 * (rand() - 0.5), vary(skyAt(x, y), rand, 14),
      { with: vary(skyAt(x, y + 40 * u), rand, 20), dry: 0.12 }), 34 * u, 0, hz + 20 * u, takes);
  scatter(rand, x0, y0, x1, hz, 30 * u, (x, y) => {
    const here = skyAt(x, y), k = cloud(x / H + 3, y / H * 1.7);
    let c = mix(here, pick(rand, SKY_TOUCH), 0.18 + rand() * 0.3), d = mix(here, pick(rand, SKY_TOUCH), 0.2);
    if (k > 0.22) { c = mix(here, pick(rand, CLOUD), Math.min(0.62, (k - 0.1) * 0.9)); d = mix(c, here, 0.5); }
    dab(b, x, y, (56 + rand() * 60) * u, (18 + rand() * 13) * u, lean(x, y) + (rand() - 0.5) * 0.3, 0.16 * (rand() - 0.5), vary(c, rand, 12), { with: vary(d, rand, 14), dry: 0.42, alpha: 0.92 });
  }, 30 * u, 0, hz, takes);
  // a few late touches, and the first stars
  scatter(rand, x0, y0, x1, hz * 0.86, 74 * u, (x, y) => {
    const k = rand();
    if (k < 0.4) dab(b, x, y, (22 + rand() * 26) * u, (7 + rand() * 6) * u, lean(x, y), 0.1, vary(mix(skyAt(x, y), k < 0.16 ? CLOUD[3]! : CLOUD[2]!, 0.55), rand, 14), { dry: 0.5 });
    else if (k > 0.82 && y < hz * 0.6) dab(b, x, y, (5 + rand() * 5) * u, (4 + rand() * 3) * u, rand() * 3, 0, k > 0.93 ? hex("#ffe7ae") : hex("#e9b768"), { dry: 0, alpha: 0.9 });
  }, 74 * u, 0, hz * 0.86, takes);

  // --- roofs far away ----------------------------------------------------
  const far = rand;
  march(rand, x0, x1, 56 * u, (at) => {
    const x = at + (far() - 0.5) * 16 * u, w = (44 + far() * 50) * u, h = (90 + far() * 120) * u * (far() < 0.12 ? 1.6 : 1), top = hz - h;
    const c = mix(mix(skyAt(x, hz * 0.8), hex("#3d4573"), 0.62), DARK, 0.15 + far() * 0.15), peak = (18 + far() * 30) * u;
    hatch(b, far, [x, hz, x, top, x + w / 2, top - peak, x + w, top, x + w, hz], Math.PI / 2, 15 * u, 70 * u, () => [vary(c, far, 12), vary(mix(c, SKY[3][1], 0.2), far, 12)], { dry: 0.3 });
    for (let i = 0; i < 3; i++) if (far() < 0.5) dab(b, x + w * (0.2 + far() * 0.6), top + h * (0.15 + far() * 0.6), 7 * u, 4.5 * u, 1.57, 0, mix(LAMP[1], c, 0.25), { dry: 0 });
  });

  // --- the houses -----------------------------------------------------------
  const tones = new Map<string, readonly [Rgb, Rgb]>();
  let last = -1, deep = Math.floor(rand() * DEEP.length);
  for (const h of [...t.houses].sort((p, q) => p.x - q.x)) {
    if (h.display) { tones.set(h.id, DEEP[deep++ % DEEP.length]!); continue; }
    let i = Math.floor(rand() * WALLS.length);
    if (i === last) i = (i + 2) % WALLS.length;
    tones.set(h.id, WALLS[last = i]!);
  }
  const lamps: [number, number][] = [];
  for (const h of t.houses) house(b, rand, t, h, tones.get(h.id)!, lamps);

  // --- the wet square ---------------------------------------------------------
  const deepEnd = H - hz, square = Math.min(y1, H * 1.05), wet = [hex("#1b4a58"), hex("#12323f"), hex("#26305a"), hex("#2c6468")];
  scatter(rand, x0, hz + 4 * u, x1, square, 30 * u, (x, y) => {
    const k = (y - hz) / deepEnd;
    dab(b, x, y, (70 + rand() * 90) * u, (14 + k * 14 + rand() * 8) * u, (rand() - 0.5) * 0.12, 0.05 * (rand() - 0.5), vary(mix(pick(rand, wet), DARK, k * 0.35), rand, 12), { with: vary(pick(rand, wet), rand, 12), dry: 0.18 });
  }, 14 * u, 0, hz + 4 * u, takes);
  // Each house is smeared straight down into the water.
  for (const h of t.houses) {
    const [wall, shade] = tones.get(h.id)!;
    for (let x = h.x; x < h.x + h.w; x += 15 * u) {
      const len = deepEnd * (0.3 + rand() * 0.45) * (h.display ? 1.15 : 0.9), y = hz + 3 * u;
      b.stroke([x + rand() * 8 * u, y, x + (rand() - 0.5) * 12 * u + 6 * u, y + len * 0.5, x + rand() * 8 * u, y + len], (15 + rand() * 9) * u, vary(mix(wall, DARK, 0.2), rand, 12),
        { with: vary(shade, rand, 10), dry: 0.55, alpha: 0.8, fray: 2 });
    }
  }
  // Lamps and warm walls lie on the stones as broken bars of light.
  const glow = (x: number, reach: number, width: number, strength: number) => {
    for (let y = hz + 6 * u; y < hz + deepEnd * reach; y += (7 + rand() * 9) * u) {
      const k = (y - hz) / (deepEnd * reach);
      if (rand() < 0.16 + k * 0.45) continue;
      dab(b, x + (rand() - 0.5) * width * 0.7, y, width * (0.5 + rand() * 0.9) * (1 - k * 0.3), (4 + rand() * 4.5) * u, (rand() - 0.5) * 0.12, 0, vary(k < 0.3 ? LAMP[0] : k < 0.65 ? LAMP[1] : LAMP[2], rand, 16),
        { alpha: strength * (1 - k * 0.65), dry: 0.35, with: LAMP[2] });
    }
  };
  for (const [x] of lamps) glow(x, 0.45 + rand() * 0.35, 26 * u, 0.8);
  // stones and puddle edges catch the sky
  scatter(rand, x0, hz + 10 * u, x1, square, 58 * u, (x, y) => {
    const k = (y - hz) / deepEnd, c = rand() < 0.24 ? mix(LAMP[2], wet[0]!, 0.45) : rand() < 0.5 ? CLOUD[0]! : hex("#3b5f8a");
    dab(b, x, y, (16 + k * 34 + rand() * 20) * u, (3 + k * 4) * u, (rand() - 0.5) * 0.1, (rand() - 0.45) * 0.12, vary(c, rand, 14), { dry: 0.6, alpha: 0.55 });
  }, 17 * u, 0, hz + 10 * u, takes);
  // the edge of the pavement: a run of strokes, never one ruled line
  march(rand, x0, x1, 45 * u, (x) =>
    dab(b, x + rand() * 30 * u, hz + (1 + rand() * 4) * u, (40 + rand() * 50) * u, (6 + rand() * 5) * u, (rand() - 0.5) * 0.05, 0, vary(rand() < 0.4 ? hex("#7a5a3c") : hex("#152a38"), rand, 14), { dry: 0.35 }));

  // --- people, lamps and trees in front ---------------------------------------
  b.marking = true;
  const ground = H * 0.952;
  const stone = [DARK, hex("#1a2f3f"), hex("#2b2a40"), hex("#33302f")];
  // Below the picture the pavement goes on, darker towards the viewer.
  scatter(rand, x0, H, x1, y1, 60 * u, (x, y) => dab(b, x, y, (150 + rand() * 90) * u, (44 + rand() * 16) * u, (rand() - 0.5) * 0.12, 0.04, vary(pick(rand, stone), rand, 7), { with: DARK, dry: 0.08 }), 30 * u, 0, H, takes);
  scatter(rand, x0, ground, x1, y1, 34 * u, (x, y) => {
    const k = Math.min(1, Math.max(0, y / H - 1) / 1.1), c = rand() < 0.1 * Math.min(1, k * 8) ? mix(wet[3]!, DARK, 0.3) : pick(rand, stone);
    dab(b, x, y + 5 * u, (60 + rand() * 80) * (1 + k * 0.5) * u, (12 + rand() * 9) * (1 + k * 0.5) * u, (rand() - 0.5) * 0.1, 0.06 * (rand() - 0.5), vary(mix(c, DARK, k * 0.6), rand, 9), { with: vary(mix(hex("#24434e"), DARK, k * 0.6), rand, 10), dry: 0.25 });
  }, 11 * u, 0, ground, takes);
  const spots = rand() < 0.5 ? 1 : -1;
  const foliage: Scene["leaves"] = [];
  const room = { left: t.keep.min, right: W - t.keep.max };
  for (const side of [-1, 1] as const) {
    const space = side < 0 ? room.left : room.right;
    if (space < 90 * u) continue;
    const at = (f: number) => side < 0 ? t.keep.min - space * f : t.keep.max + space * f;
    if (space > 180 * u) lantern(b, rand, at(0.16 + rand() * 0.08), ground + 6 * u, 150 * u, u, glow);
    const near = side === spots;
    tree(b, rand, t, at(near ? 0.86 : 0.68), ground + 12 * u, (near ? 0.86 : 0.66) * H, side, foliage);
    if (near && space > 300 * u) tree(b, rand, t, at(0.44), ground - 6 * u, 0.42 * H, side, foliage);
  }
  // No room for a tree beside tall houses: a branch reaches in from above.
  if (t.portrait && !(t.words && t.words.top < H * 0.3)) {
    const from = rand() < 0.5 ? -1 : 1;
    // Its tree stands outside the picture, where only a wider page shows it.
    tree(b, rand, t, from < 0 ? -W * 0.3 : W * 1.3, ground + 12 * u, H * 0.96, from, []);
    bough(b, rand, t, from, foliage);
  }
  // Two people under one umbrella, walking home.
  const free = Math.max(room.left, room.right) > 260 * u, right = room.right >= room.left;
  if (free) couple(b, rand, right ? t.keep.max + (room.right * 0.36) : t.keep.min - room.left * 0.36, ground + 16 * u, 118 * u);
  else couple(b, rand, W * (rand() < 0.5 ? 0.3 : 0.72), ground + 14 * u, 92 * u);
  // fallen leaves
  scatter(rand, x0, hz + deepEnd * 0.35, x1, y1, 84 * u, (x, y) => {
    const k = (y - hz) / deepEnd;
    if (rand() > Math.min(1, k * 0.95) / Math.max(1, k * 0.8) || y < ground && x > t.keep.min + 40 * u && x < t.keep.max - 40 * u) return;
    dab(b, x, y, (8 + rand() * 9) * u, (4 + rand() * 4) * u, (rand() - 0.5) * 0.9, 0.15, vary(pick(rand, LEAF), rand, 16), { dry: 0.1, taper: [0.5, 0.3] });
  }, 40 * u, 0, hz + deepEnd * 0.35, takes);
  b.marking = false;
  return { leaves: foliage, glows: [], flow: [], room: [LAMP[0], LAMP[1], hex("#c9632a")], wash: [hex("#6e4636"), hex("#83562f"), hex("#54405a")] };
}

function house(b: Board, rand: Dice, t: Town, h: House, [wall, shade]: readonly [Rgb, Rgb], lamps: [number, number][]): void {
  const { u, horizon: hz } = t, tall = hz - h.top;
  const lit = h.display ? 0.32 : 0.8, foot = h.display ? 0.16 : 0.34, mist = h.display ? 0 : (1 - h.depth) * 0.12;
  const at = (x: number, y: number): readonly [Rgb, Rgb] => {
    const k = Math.max(0, 1 - (hz - y) / (tall * foot)), side = (x - h.x) / h.w;
    let c = mix(mix(wall, shade, 0.25 + side * 0.6 + (rand() - 0.5) * 0.5), SKY[2][1], mist);
    if (k > 0) c = mix(c, k > 0.6 ? LAMP[2] : hex("#b5703a"), k * lit * (0.5 + rand() * 0.45));
    return [vary(c, rand, h.display ? 7 : 11), vary(mix(c, rand() < 0.5 ? shade : pick(rand, SKY_TOUCH), 0.35), rand, h.display ? 6 : 10)];
  };
  // chimneys stand behind the roof
  if (h.chimney) {
    const cx = h.x + h.w * h.chimney, cw = Math.min(16 * u, h.w * 0.16), ct = h.top - h.rise * 1.12;
    hatch(b, rand, [cx, h.top, cx, ct, cx + cw, ct, cx + cw, h.top], Math.PI / 2, 8 * u, 40 * u, () => [vary(mix(shade, hex("#5a2f2c"), 0.5), rand, 9), shade]);
  }
  const roof = pick(rand, ROOFS), line = roofline(h);
  hatch(b, rand, [...line, h.x + h.w, h.top + 3 * u, h.x, h.top + 3 * u], 0, 16 * u, 90 * u, () => [mix(roof, SKY[1][1], 0.3), roof], { dry: 0, fray: 0.1, taper: [1, 1] }, 0.05);
  hatch(b, rand, [...line, h.x + h.w, h.top + 6 * u, h.x, h.top + 6 * u], h.roof === "step" || h.roof === "bell" ? Math.PI / 2 : rand() < 0.5 ? 1.05 : -1.05,
    (h.display ? 17 : 11) * u, (h.display ? 60 : 40) * u, (x, y) => {
      const base = h.roof === "step" || h.roof === "bell" ? at(x, y)[0] : mix(roof, SKY[1][1], 0.2 + rand() * 0.2);
      return [vary(base, rand, 10), vary(mix(base, SKY[2][1], 0.35), rand, 10)];
    }, { dry: 0.25 }, 0.6);
  // the wall, mostly downwards, with a few strokes across
  hatch(b, rand, [h.x, hz + 3 * u, h.x, h.top - 3 * u, h.x + h.w, h.top - 3 * u, h.x + h.w, hz + 3 * u], Math.PI / 2, 30 * u, 190 * u, at, { dry: 0, fray: 0.1, taper: [1, 1] }, 0.05);
  hatch(b, rand, [h.x, hz + 3 * u, h.x, h.top, h.x + h.w, h.top, h.x + h.w, hz + 3 * u], Math.PI / 2, (h.display ? 26 : 15) * u, (h.display ? 120 : 66) * u, at, { dry: 0.2 });
  scatter(rand, h.x + 10 * u, h.top + 8 * u, h.x + h.w - 10 * u, hz, (h.display ? 46 : 30) * u, (x, y) => {
    const [c, d] = at(x, y);
    const len = Math.min((30 + rand() * 34) * u, (Math.min(x - h.x, h.x + h.w - x)) * 1.8);
    if (len > 9 * u) dab(b, x, y, len, (9 + rand() * 8) * u, (rand() - 0.5) * 0.35, 0.05, mix(c, h.display ? hex("#27566a") : hex("#8aa39a"), rand() * 0.16), { with: d, dry: 0.55, alpha: 0.75 });
  });
  // eaves and the far edge, drawn with the side of the brush
  const eave = mix(shade, DARK, 0.45);
  for (let x = h.x - 3 * u; x < h.x + h.w; x += 34 * u) dab(b, x + 17 * u, h.top + (1 + rand() * 3) * u, 44 * u, (5 + rand() * 3) * u, (rand() - 0.5) * 0.06, 0, vary(eave, rand, 7), { dry: 0.3 });
  for (let y = h.top; y < hz; y += 60 * u) dab(b, h.x + h.w - u, y + 30 * u, 74 * u, (4 + rand() * 3) * u, 1.57 + (rand() - 0.5) * 0.03, 0, vary(eave, rand, 7), { dry: 0.4, alpha: 0.85 });
  if (h.roof === "mansard") for (const f of h.display ? [0.27, 0.5, 0.73] : [0.5]) dormer(b, rand, h.x + h.w * f, h.top - h.rise * 0.36, h.rise * 0.42, roof);
  // unlit windows: a cooler, darker touch, sometimes with a pale sill
  for (const p of h.panes) {
    if (rand() < (h.display ? 0.3 : 0.12)) continue;
    const c = mix(shade, h.display ? DARK : hex("#0d2230"), h.display ? 0.42 : 0.62);
    dab(b, p.x, p.y, p.h * 1.15, p.w, 1.57 + (rand() - 0.5) * 0.08, 0, vary(c, rand, 7), { with: vary(mix(c, SKY[2][1], 0.25), rand, 8), dry: 0.12, alpha: h.display ? 0.7 : 0.9 });
    if (rand() < 0.4) dab(b, p.x, p.y + p.h * 0.62, p.w * 1.4, 3 * u, 0, 0, mix(wall, hex("#9fb5a8"), h.display ? 0.12 : 0.3), { dry: 0.3, alpha: 0.7 });
  }
  if (h.display) front(b, rand, t, h, wall, shade, lamps);
  // a lamp or a shop at street level
  if (!h.display && rand() < 0.85) {
    const x = h.x + h.w * (0.25 + rand() * 0.5);
    lamps.push([x, hz - 16 * u]);
    for (let i = 0; i < 12; i++) {
      const a = rand() * 6.283, r = (6 + rand() * 30) * u;
      dab(b, x + Math.cos(a) * r, hz - 20 * u + Math.sin(a) * r * 0.8 - 6 * u, (16 + rand() * 12) * u, (6 + rand() * 5) * u, a + 1.57, 0.12, vary(mix(LAMP[r < 16 * u ? 0 : 1], wall, r / (52 * u)), rand, 10), { alpha: 0.7, dry: 0.4 });
    }
    dab(b, x, hz - 18 * u, 20 * u, 13 * u, 1.57, 0, hex("#ffe9b4"), { with: LAMP[0], dry: 0 });
  }
}

/** The street floor of a tall house: a lit shop, a door, an awning, and pale
 *  courses that divide the wall above. */
function front(b: Board, rand: Rand, t: Town, h: House, wall: Rgb, shade: Rgb, lamps: [number, number][]): void {
  const { u, horizon: hz } = t, tall = hz - h.top, high = Math.min(46 * u, tall * 0.095);
  for (const f of [0.17, 0.84]) for (let x = h.x + 6 * u; x < h.x + h.w - 24 * u; x += 38 * u)
    dab(b, x + 20 * u, h.top + tall * f + (rand() - 0.5) * 4 * u, 50 * u, (6 + rand() * 4) * u, (rand() - 0.5) * 0.06, 0, vary(mix(wall, hex("#a99a7c"), 0.26), rand, 9), { with: shade, dry: 0.35, alpha: 0.9 });
  const awning = pick(rand, [hex("#a8402c"), hex("#2f7a72"), hex("#c08a35"), hex("#6d4a86")]);
  const bays = 3, step = h.w / bays, door = Math.floor(rand() * bays);
  for (let i = 0; i < bays; i++) {
    const x = h.x + step * (i + 0.5), w = i === door ? 22 * u : step * 0.62;
    hatch(b, rand, [x - w / 2, hz - 3 * u, x - w / 2, hz - high, x + w / 2, hz - high, x + w / 2, hz - 3 * u], 1.57, 11 * u, high, () => [vary(mix(pick(rand, LAMP), shade, i === door ? 0.35 : 0.06 + rand() * 0.2), rand, 14), LAMP[2]], { dry: 0.12 }, 0.5);
    if (i !== door) { dab(b, x, hz - high - 4 * u, w * 1.2, 11 * u, 0, 0, vary(awning, rand, 12), { with: mix(awning, LAMP[0], 0.35), dry: 0.12 }); lamps.push([x + (rand() - 0.5) * 14 * u, hz]); }
    dab(b, x, hz - high * 0.45, high * 0.9, 3 * u, 1.57, 0, DARK, { dry: 0.2, alpha: 0.8 });
  }
}

function dormer(b: Board, rand: Rand, x: number, y: number, s: number, roof: Rgb): void {
  hatch(b, rand, [x - s * 0.42, y + s * 0.5, x - s * 0.42, y - s * 0.2, x, y - s * 0.62, x + s * 0.42, y - s * 0.2, x + s * 0.42, y + s * 0.5], 1.57, s * 0.24, s, () => [vary(mix(roof, SKY[2][1], 0.3), rand, 9), roof]);
  dab(b, x, y + s * 0.1, s * 0.62, s * 0.4, 1.57, 0, rand() < 0.45 ? LAMP[1] : DARK, { with: rand() < 0.45 ? LAMP[2] : hex("#17303f"), dry: 0.05 });
}

function lantern(b: Board, rand: Rand, x: number, y: number, tall: number, u: number, glow: (x: number, reach: number, width: number, strength: number) => void): void {
  const top = y - tall;
  glow(x, 0.95, 40 * u, 0.62);
  // light is painted around the lamp as rings of short strokes
  for (let r = 74 * u; r > 10 * u; r -= 11 * u) for (let a = rand(); a < 6.4; a += 15 * u / r + 0.12) {
    if (rand() < 0.35) continue;
    const k = r / (80 * u);
    dab(b, x + Math.cos(a) * r, top + Math.sin(a) * r, (18 + rand() * 10) * u, (6 + rand() * 4) * u, a + 1.57, 0.14, vary(mix(LAMP[0], k > 0.6 ? hex("#c77a35") : LAMP[1], k), rand, 12), { alpha: 0.62 - k * 0.42, dry: 0.5 });
  }
  b.stroke([x, y, x + u, y - tall * 0.5, x, top + 14 * u], 6 * u, DARK, { with: hex("#3a3a44"), dry: 0.05, taper: [1.3, 0.8], fray: 0.1 });
  dab(b, x, y, 26 * u, 7 * u, 0, 0, DARK, { dry: 0 });
  dab(b, x, top, 26 * u, 17 * u, 1.57, 0, hex("#fff1c9"), { with: LAMP[0], dry: 0 });
  dab(b, x, top - 15 * u, 24 * u, 6 * u, 0, 0.12, DARK, { dry: 0 });
  dab(b, x, top + 14 * u, 16 * u, 5 * u, 0, 0, DARK, { dry: 0 });
}

/** A tree is a dark gesture and a cloud of leaves. */
function tree(b: Board, rand: Rand, t: Town, x: number, y: number, tall: number, side: -1 | 1, falling: Scene["leaves"]): void {
  const { u, keep } = t, tips: [number, number, number][] = [], limbs: [number[], number][] = [];
  const clear = (px: number, pad: number) => side < 0 ? px < keep.min - pad : px > keep.max + pad;
  const grow = (x0: number, y0: number, len: number, angle: number, w: number, depth: number) => {
    if (!clear(x0 + Math.cos(angle) * len, 34 * u)) angle = Math.PI - angle;
    const bend = (rand() - 0.5) * 0.5, x1 = x0 + Math.cos(angle) * len * 0.5, y1 = y0 + Math.sin(angle) * len * 0.5;
    const x2 = x1 + Math.cos(angle + bend) * len * 0.5, y2 = y1 + Math.sin(angle + bend) * len * 0.5;
    // A limb starts inside the one it grows from: strokes end ragged.
    limbs.push([[x0 - Math.cos(angle) * w * 0.7, y0 - Math.sin(angle) * w * 0.7, x1, y1, x2, y2], w]);
    if (depth > 1) tips.push([x2, y2, len]);
    if (depth > 4 || w < 1.6 * u) return;
    const kids = depth ? 2 + Number(rand() < 0.35) : 3;
    for (let i = 0; i < kids; i++) grow(x2, y2, len * (0.62 + rand() * 0.2), angle + bend * 0.5 + (i / (kids - 1) - 0.5) * (1.15 + rand() * 0.5) + (rand() - 0.5) * 0.2, w * (0.58 + rand() * 0.14), depth + 1);
  };
  const trunk = tall * 0.4, foot = Math.max(12 * u, tall * 0.03), big = Math.max(1, tall / (930 * u));
  b.stroke([x - foot * 0.2, y, x + side * 4 * u, y - trunk * 0.55, x + side * 10 * u, y - trunk], foot, BARK, { with: BARK_LIT, dry: 0.15, taper: [1.35, 0.78] });
  b.stroke([x - side * foot * 0.36, y, x + side * 1 * u - side * foot * 0.3, y - trunk * 0.95], foot * 0.3, hex("#a8693a"), { dry: 0.62, alpha: 0.8 });
  grow(x + side * 10 * u, y - trunk + 4 * u, tall * 0.2, -Math.PI / 2 + side * 0.12, foot * 0.72, 0);
  for (const [line, w] of limbs) b.stroke(line, Math.max(2 * u, w), vary(BARK, rand, 6), { with: BARK_LIT, dry: 0.2, taper: [1.1, 0.7], fray: 0.3 });
  // Leaves in masses: dark and red below, gold where the sky reaches them.
  let top = Infinity, bottom = -Infinity;
  for (const [, ty] of tips) { top = Math.min(top, ty); bottom = Math.max(bottom, ty); }
  const laid: [number, number, number][] = [];
  for (const [tx, ty, len] of tips) for (let i = 0; i < 9 * Math.pow(big, 1.5); i++) {
    const a = rand() * 6.283, r = Math.sqrt(rand()) * Math.max(26 * u, len * 0.95), lx = tx + Math.cos(a) * r * 1.15, ly = ty + Math.sin(a) * r * 0.85;
    if (clear(lx, 14 * u)) laid.push([lx, ly, rand()]);
  }
  laid.sort((p, q) => q[1] - p[1] + (p[2] - q[2]) * 60 * u);
  for (const [lx, ly, k] of laid) {
    const shade = (ly - top) / Math.max(1, bottom - top) + (k - 0.5) * 0.7;
    const c = shade < 0.25 ? pick(rand, [LEAF[0]!, LEAF[2]!, LEAF[5]!]) : shade < 0.65 ? pick(rand, [LEAF[0]!, LEAF[1]!, LEAF[5]!]) : pick(rand, [LEAF[3]!, LEAF[4]!, LEAF[1]!, LEAF[6]!]);
    dab(b, lx, ly, (11 + rand() * 13) * u * Math.sqrt(big), (7 + rand() * 6) * u * Math.sqrt(big), -0.5 + (rand() - 0.5) * 1.7, 0.16, vary(c, rand, 18), { with: vary(mix(c, LEAF[3]!, 0.4), rand, 14), dry: 0.12, taper: [0.6, 0.45] });
  }
  for (let i = 0; i < 10; i++) { const [lx, ly] = pick(rand, laid.length ? laid : [[x, y - trunk, 0]]); falling.push({ x: lx!, y: ly!, color: pick(rand, LEAF), size: (9 + rand() * 7) * u, phase: rand() }); }
}

/** Twigs and leaves hanging into a corner of an upright picture. */
function bough(b: Board, rand: Rand, t: Town, side: -1 | 1, falling: Scene["leaves"]): void {
  const { W, u, crest } = t, X = (f: number) => side < 0 ? W * f : W * (1 - f), reach = Math.min(1, crest / (430 * u));
  const twigs: number[][] = [];
  for (const [f, y0, len, drop] of [[-0.05, 0.1, 0.46, 0.2], [-0.05, 0.3, 0.3, 0.34], [0.12, -0.05, 0.4, 0.42]] as const) {
    const line: number[] = [];
    for (let i = 0; i <= 5; i++) { const k = i / 5; line.push(X(f + len * k), crest * (y0 + drop * k * k * reach) + (rand() - 0.5) * 9 * u); }
    twigs.push(line);
    b.stroke(line, 9 * u, vary(BARK, rand, 6), { with: BARK_LIT, dry: 0.15, taper: [1.2, 0.35], fray: 0.3 });
  }
  const laid: [number, number][] = [];
  for (const line of twigs) for (let i = 0; i < 130; i++) {
    const at = Math.min(4.99, 0.4 + Math.pow(rand(), 0.8) * 4.6), k = Math.floor(at), v = at - k, spread = (26 + 30 * (1 - Math.abs(at / 5 - 0.6))) * u, a = rand() * 6.283, r = Math.sqrt(rand()) * spread;
    laid.push([line[k * 2]! + (line[k * 2 + 2]! - line[k * 2]!) * v + Math.cos(a) * r, line[k * 2 + 1]! + (line[k * 2 + 3]! - line[k * 2 + 1]!) * v + Math.sin(a) * r * 0.8 + 6 * u]);
  }
  laid.sort((p, q) => q[1] - p[1] + (rand() - 0.5) * 50 * u);
  const low = Math.max(...laid.map((l) => l[1]));
  for (const [x, y] of laid) {
    const shade = y / low + (rand() - 0.5) * 0.7, c = shade < 0.45 ? pick(rand, [LEAF[0]!, LEAF[2]!, LEAF[5]!]) : shade < 0.8 ? pick(rand, [LEAF[0]!, LEAF[1]!, LEAF[5]!]) : pick(rand, [LEAF[3]!, LEAF[4]!, LEAF[1]!]);
    dab(b, x, y, (12 + rand() * 13) * u, (8 + rand() * 6) * u, -0.5 * side + (rand() - 0.5) * 1.6, 0.16, vary(c, rand, 18), { with: vary(mix(c, LEAF[3]!, 0.4), rand, 14), dry: 0.12, taper: [0.6, 0.45] });
  }
  // Those that fall keep to the edge, clear of the writing.
  const edge = laid.filter(([x]) => side < 0 ? x < W * 0.05 : x > W * 0.95);
  for (let i = 0; i < 7 && edge.length; i++) { const [x, y] = pick(rand, edge); falling.push({ x, y, color: pick(rand, LEAF), size: (10 + rand() * 6) * u, phase: rand() }); }
}

function couple(b: Board, rand: Rand, x: number, y: number, tall: number): void {
  const s = tall / 100, coat = [hex("#141c2c"), hex("#43232c")] as const;
  for (const i of [0, 1]) {
    const px = x + (i ? 11 : -11) * s, head = y - (i ? 74 : 80) * s;
    // legs, coat, shoulders, head: five touches each
    dab(b, px - 4 * s, y - 13 * s, 28 * s, 6 * s, 1.5, 0, hex("#0d1119"), { dry: 0.05 });
    dab(b, px + 5 * s, y - 12 * s, 26 * s, 6 * s, 1.72, 0, hex("#0d1119"), { dry: 0.05 });
    b.stroke([px, head + 9 * s, px - s, y - 44 * s, px - 2 * s, y - 20 * s], 22 * s, coat[i]!, { with: mix(coat[i]!, hex("#c4713a"), 0.32), dry: 0.08, taper: [0.75, 1.15], fray: 0.15 });
    dab(b, px, head, 14 * s, 11 * s, 1.57, 0, hex("#2a1d22"), { with: hex("#8a5a40"), dry: 0 });
  }
  // the umbrella, and what the street gives back of it
  const red = hex("#c2402c"), cy = y - 96 * s;
  b.stroke([x + 2 * s, cy, x, y - 52 * s], 2.6 * s, hex("#1a1418"), { dry: 0, fray: 0 });
  for (let i = 0; i < 9; i++) {
    const f = i / 8 - 0.5, tip = [x + f * 84 * s, cy + 9 * s + Math.abs(f) * 14 * s] as const;
    b.stroke([x + f * 10 * s, cy - 18 * s, x + f * 56 * s, cy - 13 * s + Math.abs(f) * 14 * s, tip[0], tip[1]], 14 * s, vary(mix(red, i < 4 ? hex("#f0803a") : hex("#6b1f2c"), Math.abs(f) * 0.9), rand, 10), { with: vary(red, rand, 12), dry: 0.08, taper: [0.5, 0.95], fray: 0.15 });
  }
}
