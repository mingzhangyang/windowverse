// 星月夜 · after Van Gogh. The whole sky follows one current: it runs in from
// the side, coils into two great eddies and circles every star, and each
// stroke is drawn along it. Below lie blue hills, a village outlined in
// dark blue, a cypress like a flame, and a river that carries the lights.
import { Board, dab, hatch, hex, march, mix, pick, ramp, scatter, vary, type Dice, type Rand, type Rgb } from "./board";
import { roofline, type House, type Town } from "./town";
import type { Scene } from "./scene";

const NIGHT = [hex("#14245c"), hex("#1a3377"), hex("#101c4a"), hex("#1f4390")];
const BLUE = [hex("#2a56a8"), hex("#3568b8"), hex("#2449a0"), hex("#3f7cc0"), hex("#2f6aa0")];
const PALE = [hex("#8fb8d8"), hex("#b9d3dc"), hex("#6fa0cf"), hex("#d9e2cf"), hex("#a8cfc6")];
const GOLD = [hex("#ffd84a"), hex("#f7bd2e"), hex("#ffe98c"), hex("#eda321")];
const LINE = hex("#0c1536"), INK = hex("#10204c");
const WALLS: readonly (readonly [Rgb, Rgb])[] = [
  ["#33568c", "#22407a"], ["#2f6b84", "#1f4a72"], ["#4a5f94", "#2d4180"], ["#3f7488", "#285272"], ["#5a6f8c", "#36497a"],
].map(([a, b]) => [hex(a!), hex(b!)] as const);
const DEEP: readonly (readonly [Rgb, Rgb])[] = [
  ["#20386e", "#15264f"], ["#1e4466", "#142c50"], ["#2a3568", "#1a2350"], ["#1c3c74", "#142856"],
].map(([a, b]) => [hex(a!), hex(b!)] as const);
const ROOFS = [hex("#4a5a78"), hex("#6a5c4a"), hex("#36507a"), hex("#54706e")];

interface Eddy { x: number; y: number; r: number; turn: 1 | -1 }
interface Star { x: number; y: number; r: number; phase: number }
interface Sky { eddies: Eddy[]; stars: Star[]; moon: Star }

/** Where things hang: the eddies and stars keep to the open sky, above the
 *  roofs beside the writing and over the towers that carry it. The sky does
 *  not end where the picture does: a page that is larger shows more of it. */
export function planSky(t: Town, rand: Rand): Sky {
  const { W, H, u, horizon: hz, keep, crest, words, portrait } = t, flip = !portrait && keep.min < W - keep.max;
  const X = (f: number) => W * (flip ? 1 - f : f), size = Math.min(W, H);
  const moon: Star = portrait ? { x: W * 0.83, y: crest * 0.2, r: size * 0.062, phase: 0 } : { x: X(0.905), y: hz * 0.17, r: size * 0.066, phase: 0 };
  const eddies: Eddy[] = portrait
    ? [{ x: W * 0.4, y: crest * 0.42, r: W * 0.2, turn: 1 }, { x: W * 0.7, y: crest * 0.66, r: W * 0.115, turn: 1 }]
    : [{ x: X(0.3), y: hz * 0.25, r: Math.min(H * 0.17, crest * 0.62), turn: 1 }, { x: X(0.735), y: hz * 0.42, r: H * 0.1, turn: 1 }];
  const stars: Star[] = [], want = portrait ? 8 : 11;
  const roof = (x: number) => x > keep.min && x < keep.max ? crest - 8 * u : portrait ? crest + 120 * u : hz * 0.58;
  for (let i = 0; stars.length < want && i < 900; i++) {
    const r = size * (0.011 + rand() * 0.0155), x = W * (0.03 + rand() * 0.94), y = H * 0.035 + rand() * (roof(x) - H * 0.05);
    if (y + r * 3 > roof(x) || Math.hypot(x - moon.x, y - moon.y) < moon.r * 3.4 + r * 3) continue;
    if (eddies.some((e) => Math.hypot(x - e.x, y - e.y) < e.r * 0.92 + r * 3)) continue;
    // A word written among the stars must not be read through them.
    if (words && x > words.left - r * 2.6 && x < words.right + r * 2.6 && y > words.top - r * 2.6 && y < words.bottom + r * 2.6) continue;
    if (stars.some((s) => Math.hypot(x - s.x, y - s.y) < (r + s.r) * 3.6)) continue;
    stars.push({ x, y, r, phase: rand() * 6.283 });
  }
  // Around the picture: eddies far enough out to leave it alone, and stars
  // that thin out as the sky deepens.
  for (const [f, y, r] of [[0.4, -600, 235], [0.69, -1010, 150], [0.3, -1480, 230], [0.72, -1830, 140]] as const) eddies.push({ x: X(f), y: y * u, r: r * u, turn: 1 });
  for (const side of [-1, 1] as const) for (const [d, y, r] of [[600, 0.3, 215], [1130, 0.46, 135], [1640, 0.27, 210]] as const) eddies.push({ x: side < 0 ? -d * u : W + d * u, y: hz * y, r: r * u, turn: 1 });
  const cell = 270 * u, out = 2000 * u;
  for (let y = -out; y < hz * 0.5; y += cell) for (let x = -out; x < W + out; x += cell) {
    const r = size * (0.011 + rand() * 0.0155), sx = x + (0.2 + rand() * 0.6) * cell, sy = y + (0.2 + rand() * 0.6) * cell, phase = rand() * 6.283, luck = rand();
    if (sx > 0 && sx < W && sy > -r || sy > hz * 0.55 || luck > 0.8 - 0.4 * Math.max(0, -sy) / out) continue;
    if (Math.hypot(sx - moon.x, sy - moon.y) < moon.r * 3.4 + r * 3 || eddies.some((e) => Math.hypot(sx - e.x, sy - e.y) < e.r * 0.92 + r * 3) || stars.some((s) => Math.hypot(sx - s.x, sy - s.y) < (r + s.r) * 3.6)) continue;
    stars.push({ x: sx, y: sy, r, phase });
  }
  return { eddies, stars, moon };
}

export function paintStarry(b: Board, t: Town, rand: Dice): Scene {
  const { W, H, u, horizon: hz } = t;
  // Strokes that begin outside the board reach into it.
  const reach = 90 * u, x0 = b.x0 - reach, x1 = b.x0 + b.w + reach, y0 = b.y0 - reach, y1 = b.y0 + b.h + reach, takes = (x: number, y: number) => b.takes(x, y, reach);
  const sky = planSky(t, rand), lights = [...sky.stars, sky.moon], p1 = rand() * 6.283, p2 = rand() * 6.283;
  const swell = (x: number) => 0.05 * Math.sin(x / H * 4.1 + p1) + 0.022 * Math.sin(x / H * 9.7 + p2);
  /** What is close enough to a point to bend the wind there. */
  const known = new Map<number, { eddies: Eddy[]; lights: Star[] }>(), square = 180 * u;
  const near = (x: number, y: number) => {
    const i = Math.floor(x / square), j = Math.floor(y / square), key = i * 4096 + j;
    let v = known.get(key);
    if (!v) {
      const close = (s: Star, far: number) => Math.hypot(s.x - (i + 0.5) * square, s.y - (j + 0.5) * square) < s.r * far + square * 0.71;
      known.set(key, v = { eddies: sky.eddies.filter((e) => close({ ...e, phase: 0 }, 2.7)), lights: lights.filter((s) => close(s, 8)) });
    }
    return v;
  };
  /** The current at a point, as an angle: a wind with the eddies laid over it. */
  const current = (x: number, y: number): number => {
    let vx = 1, vy = 0.2 * Math.cos(x / H * 4.1 + p1) + 0.2 * Math.cos(x / H * 9.7 + p2);
    const { eddies, lights } = near(x, y);
    for (const e of eddies) {
      const dx = (x - e.x) / e.r, dy = (y - e.y) / e.r, d2 = dx * dx + dy * dy;
      if (d2 > 7.29) continue;
      const k = 5 * Math.exp(-d2 * 0.95), d = Math.sqrt(d2) + 1e-6;
      vx += (-dy * e.turn - dx * 0.24) / Math.max(0.35, d) * k; vy += (dx * e.turn - dy * 0.24) / Math.max(0.35, d) * k;
    }
    for (const s of lights) {
      const dx = (x - s.x) / s.r, dy = (y - s.y) / s.r, d2 = dx * dx + dy * dy;
      if (d2 > 64) continue;
      const k = 9 * Math.exp(-d2 * (s === sky.moon ? 0.16 : 0.085)), d = Math.sqrt(d2) + 1e-6;
      vx += -dy / d * k; vy += dx / d * k;
    }
    return Math.atan2(vy, vx);
  };
  const trace = (x: number, y: number, len: number, step = 8 * u): number[] => {
    const back: number[] = [], line = [x, y], half = Math.max(1, Math.round(len / step / 2));
    let px = x, py = y;
    for (let i = 0; i < half; i++) { const a = current(px, py); px -= Math.cos(a) * step; py -= Math.sin(a) * step; back.unshift(px, py); }
    px = x; py = y;
    for (let i = 0; i < half; i++) { const a = current(px, py); px += Math.cos(a) * step; py += Math.sin(a) * step; line.push(px, py); }
    return [...back, ...line];
  };
  /** The colour the current carries here. */
  const tint = (x: number, y: number): readonly [Rgb, Rgb, number] => {
    const { eddies, lights } = near(x, y);
    for (const s of lights) {
      const d = Math.hypot(x - s.x, y - s.y) / s.r, moon = s === sky.moon, far = moon ? 2.9 : 4.4;
      if (d > far) continue;
      // the dark side of the moon is sky
      if (moon && d < 1.16) return [pick(rand, [BLUE[4]!, BLUE[2]!, NIGHT[3]!]), PALE[4]!, 0.2];
      const k = d / far, ring = Math.sin(d * (moon ? 6.6 : 4.4));
      if (k < 0.55) return [ring > -0.35 ? pick(rand, GOLD) : pick(rand, [PALE[3]!, PALE[4]!, GOLD[3]!]), GOLD[1]!, 1];
      if (rand() > (k - 0.55) * 1.7) return [ring > 0 ? pick(rand, PALE) : pick(rand, [GOLD[2]!, PALE[3]!, PALE[4]!]), PALE[2]!, 1];
    }
    for (const e of eddies) {
      const dx = x - e.x, dy = y - e.y, d = Math.hypot(dx, dy) / e.r;
      if (d > 1.5) continue;
      const arm = Math.sin(d * 11 - Math.atan2(dy, dx) * e.turn);
      if (arm > 0.15 && rand() < 1.25 - d * 0.55) return [pick(rand, PALE), pick(rand, BLUE), 1];
      if (arm > -0.45 || d < 0.25) return [pick(rand, BLUE), pick(rand, PALE), 0.4];
      return [pick(rand, NIGHT), BLUE[2]!, 0];
    }
    // bands of the wind: dark, blue, and here and there a pale thread
    const band = Math.sin((y / H - swell(x)) * 47 + 2.2 * Math.sin(x / H * 1.7 + p2)), low = Math.max(0, (y / hz - 0.62) / 0.38);
    // a milky wave rolls along the hills
    const wave = Math.abs(y / hz - 0.79 - swell(x) * 1.5);
    if (wave < 0.045 && rand() < 0.75) return [pick(rand, PALE), pick(rand, BLUE), 1];
    // Far above the town the night is deeper, and its threads are fewer.
    const deep = Math.min(1, Math.max(0, -y / (1500 * u)));
    if (rand() < deep * 0.6) return [pick(rand, NIGHT), pick(rand, BLUE), 0];
    if (band > 0.72 && rand() < 0.55) return [pick(rand, [PALE[2]!, BLUE[3]!, PALE[4]!]), BLUE[1]!, 0.5];
    if (band > -0.25 || rand() < low * 0.8) return [pick(rand, BLUE), pick(rand, NIGHT), 0.2];
    return [pick(rand, NIGHT), pick(rand, BLUE), 0];
  };

  // --- the sky -------------------------------------------------------------
  b.fill(hex("#16265a"));
  scatter(rand, x0, y0, x1, hz, 46 * u, (x, y) => b.stroke(trace(x, y, 110 * u, 14 * u), (34 + rand() * 12) * u, vary(pick(rand, NIGHT), rand, 9), { with: vary(BLUE[2]!, rand, 9), dry: 0.1 }), 34 * u, 0, hz, takes);
  scatter(rand, x0, y0, x1, hz, 15.5 * u, (x, y) => {
    const [c, d, k] = tint(x, y);
    b.stroke(trace(x, y, (30 + rand() * 34) * u), (7.4 + rand() * 4 + k * 1.2) * u, vary(c, rand, 13), { with: vary(mix(c, d, 0.5), rand, 12), dry: 0.22, fray: 0.7, taper: [0.75, 0.6] });
  }, 11 * u, 0, hz, takes);
  for (const s of sky.stars) star(b, rand, s, u);
  crescent(b, rand, sky.moon, u);

  // --- hills -----------------------------------------------------------------
  for (const [k, lift, colors] of [
    [0, 0.17, [hex("#3b66a6"), hex("#4f7fb4"), hex("#2f5796"), hex("#6a97b8")]],
    [1, 0.115, [hex("#274a8a"), hex("#33609a"), hex("#1f3c78"), hex("#4a7a94")]],
  ] as const) {
    const q = rand() * 6, ridge = (x: number) => hz - H * (lift + 0.035 * Math.sin(x / H * 3.3 + q) + 0.018 * Math.sin(x / H * 8.1 + q * 2));
    march(rand, x0, x1, 13 * u, (x) => { for (let y = ridge(x); y < hz; y += 13 * u) {
      if (k === 0 && y > hz - H * 0.09) break;
      const px = x + rand() * 13 * u, py = y + rand() * 10 * u, a = Math.atan2(ridge(px + 5 * u) - ridge(px - 5 * u), 10 * u) + 0.25 * Math.sin(py / u * 0.05);
      dab(b, px, py, (30 + rand() * 26) * u, (9 + rand() * 5) * u, a, 0.08, vary(pick(rand, colors), rand, 10), { with: vary(pick(rand, colors), rand, 12), dry: 0.18 });
    } });
    march(rand, x0, x1, 34 * u, (x) => { if (rand() < 0.86) b.stroke([x, ridge(x), x + 22 * u, ridge(x + 22 * u), x + 44 * u, ridge(x + 44 * u)], (4 + rand() * 2.5) * u, LINE, { dry: 0.35, alpha: 0.85 }); });
  }

  // --- the village --------------------------------------------------------------
  const tones = new Map<string, readonly [Rgb, Rgb]>();
  let last = -1, deep = Math.floor(rand() * DEEP.length);
  for (const h of [...t.houses].sort((p, q) => p.x - q.x)) {
    if (h.display) { tones.set(h.id, DEEP[deep++ % DEEP.length]!); continue; }
    let i = Math.floor(rand() * WALLS.length);
    if (i === last) i = (i + 1) % WALLS.length;
    tones.set(h.id, WALLS[last = i]!);
  }
  // One of the small houses is the church.
  const church = t.houses.filter((h) => !h.display && (h.x + h.w < t.keep.min + 50 * u || h.x > t.keep.max - 50 * u) && h.x > 20 * u && h.x + h.w < W - 20 * u)
    .sort((p, q) => Math.abs(p.x + p.w / 2 - t.keep.max - 160 * u) - Math.abs(q.x + q.w / 2 - t.keep.max - 160 * u))[0];
  if (church && !t.portrait) { church.roof = "steep"; church.rise = Math.min(church.w * 2.6, 210 * u); church.chimney = 0; }
  for (const h of t.houses) house(b, rand, t, h, tones.get(h.id)!);

  // --- the river -------------------------------------------------------------------
  const deepEnd = H - hz, shore = Math.min(y1, H * 1.03), river = [[0, hex("#2f62a4")], [0.35, hex("#234a92")], [0.75, hex("#183472")], [1, hex("#12245a")]] as const;
  scatter(rand, x0, hz + 2 * u, x1, shore, 22 * u, (x, y) => {
    const k = Math.max(0, (y - hz) / deepEnd), c = ramp(river, k + (rand() - 0.5) * 0.22);
    dab(b, x, y, (44 + k * 40 + rand() * 36) * u, (8 + k * 7 + rand() * 4) * u, (rand() - 0.5) * 0.1 + 0.05 * Math.sin(x / u * 0.012), 0.06 * (rand() - 0.5), vary(c, rand, 12), { with: vary(rand() < 0.35 ? BLUE[4]! : c, rand, 16), dry: 0.16 });
  }, 8.5 * u, 0, hz + 2 * u, takes);
  for (const h of t.houses) {
    const [wall] = tones.get(h.id)!;
    scatter(rand, h.x, hz + 3 * u, h.x + h.w, hz + deepEnd * (h.display ? 0.62 : 0.4), 24 * u, (x, y) => {
      if (rand() < (y - hz) / deepEnd * 1.2) return;
      dab(b, x, y, (26 + rand() * 24) * u, (6 + rand() * 4) * u, 0, 0, vary(mix(wall, INK, 0.35), rand, 9), { dry: 0.3, alpha: 0.75 });
    }, 10 * u);
  }
  scatter(rand, x0, hz + 8 * u, x1, shore, 66 * u, (x, y) => {
    const k = (y - hz) / deepEnd;
    dab(b, x, y, (24 + k * 34 + rand() * 24) * u, (4 + k * 3.4) * u, (rand() - 0.5) * 0.12, (rand() - 0.45) * 0.13, vary(rand() < 0.5 ? mix(pick(rand, PALE), BLUE[1]!, rand() * 0.5) : BLUE[3]!, rand, 12), { dry: 0.42, alpha: 0.75 });
  }, 19 * u, 0, hz + 8 * u, takes);
  // every star and lamp comes down to the viewer as a ladder of gold
  const ladder = (x: number, reach: number, width: number) => {
    for (let y = hz + 7 * u; y < hz + deepEnd * reach; y += (8.5 + rand() * 8) * u) {
      const k = (y - hz) / (deepEnd * reach);
      if (rand() < 0.12 + k * 0.35) continue;
      dab(b, x + (rand() - 0.5) * width * 0.6, y, width * (0.55 + rand() * 0.8), (4.5 + rand() * 3.5) * u, (rand() - 0.5) * 0.1, 0.03, vary(k < 0.5 ? pick(rand, GOLD) : mix(GOLD[3]!, PALE[4]!, 0.3), rand, 12), { alpha: 0.92 - k * 0.5, dry: 0.28 });
    }
  };
  for (const h of t.houses) if (!h.display && rand() < 0.75) ladder(h.x + h.w * (0.3 + rand() * 0.4), 0.3 + rand() * 0.4, 24 * u);
  if (sky.moon.x < t.keep.min || sky.moon.x > t.keep.max) ladder(sky.moon.x, 0.86, 54 * u);
  march(rand, x0, x1, 38 * u, (x) => dab(b, x + rand() * 24 * u, hz + rand() * 4 * u, (42 + rand() * 40) * u, (5 + rand() * 4) * u, (rand() - 0.5) * 0.05, 0, vary(rand() < 0.35 ? hex("#8a8f5a") : LINE, rand, 9), { dry: 0.3 }));

  // --- near bank, cypress, people ------------------------------------------------------
  b.marking = true;
  const bank = (x: number) => H * (0.948 + 0.01 * Math.sin(x / H * 3 + p1));
  const earth = [hex("#243a3a"), hex("#3c4a38"), hex("#1c2c4c"), hex("#5c5a3a"), hex("#1f3a48")];
  // Below the picture the bank becomes a field, darker towards the viewer. Its
  // furrows roll like the sky does: crests of dry grass, blue in between.
  const crests = [hex("#7d713a"), hex("#978243"), hex("#66733a"), hex("#6f7f5a")], hollows = [hex("#1c3a3a"), hex("#1d3558"), hex("#22402e"), INK];
  const wave = (x: number, y: number) => 58 * u * Math.sin(x / (270 * u) + p2 + y / (330 * u)) + 17 * u * Math.sin(x / (88 * u) + p1 - y / (120 * u));
  scatter(rand, x0, H, x1, y1, 40 * u, (x, y) => dab(b, x, y, (90 + rand() * 60) * u, (30 + rand() * 12) * u, -0.18 + (rand() - 0.5) * 0.3, 0.08, vary(pick(rand, [earth[0]!, earth[2]!, INK]), rand, 7), { with: earth[2]!, dry: 0.08 }), 24 * u, 0, H, takes);
  march(rand, x0, x1, 11 * u, (x) => { for (let y = bank(x); y < y1; y += 9 * u) {
    const px = x + rand() * 11 * u, py = y + rand() * 9 * u + 4 * u, k = Math.min(1, Math.max(0, py / H - 1) / 1.1), roll = Math.min(1, k * 6);
    const crest = Math.sin(38 * Math.log(1 + (py - H + wave(px, py)) / (620 * u))), own = () => pick(rand, rand() < roll * (0.12 + 0.75 * Math.abs(crest)) ? crest > 0 ? crests : hollows : earth);
    const level = -0.18 + (rand() - 0.5) * 0.5, run = Math.atan2(wave(px, py) - wave(px + 20 * u, py), 20 * u) + (rand() - 0.5) * 0.18;
    // Laid even where none of it shows: the next one down the column follows from it.
    dab(b, px, py, (30 + rand() * 30) * (1 + roll * 0.8 + k * 0.5) * u, (7 + rand() * 4) * (1 + k * 0.6) * u, level + (run - level) * roll, 0.12 * (1 - roll * 0.6), vary(mix(own(), INK, k * 0.5), rand, 11), { with: vary(mix(own(), INK, k * 0.35), rand, 11), dry: 0.2 });
  } });
  const left = t.keep.min, right = W - t.keep.max, side = left >= right ? -1 : 1, room = Math.max(left, right);
  if (room > 100 * u) {
    const wide = Math.min(165 * u, room * 0.5), cx = side < 0 ? left - wide * 0.62 - room * 0.3 : t.keep.max + wide * 0.62 + room * 0.3;
    cypress(b, rand, cx, H * 0.985, H * 0.86, wide, u);
    cypress(b, rand, cx - side * wide * 0.62, H * 0.985, H * 0.5, wide * 0.52, u);
  }
  if (Math.min(left, right) > 220 * u) boats(b, rand, side < 0 ? t.keep.max + right * 0.2 : left * 0.5, H * 0.925, u);
  if (Math.min(left, right) > 220 * u) walkers(b, rand, side < 0 ? W - right * 0.24 : left * 0.2, H * 0.978, 88 * u);
  else walkers(b, rand, W * 0.76, H * 0.978, 74 * u);
  b.marking = false;

  // --- the part of the sky that keeps moving ----------------------------------------------
  // Around the stage or on it: a stroke that travels stays on its side.
  const around = !!b.hole, own = (x: number, y: number) => (x > 6 * u && x < W - 6 * u && y > 6 * u && y < H) !== around && (!around || x < -6 * u || x > W + 6 * u || y < -6 * u);
  const flow: Scene["flow"] = [], open = (x: number, y: number) => y < hz * 0.76 && !b.covered(x, y)
    && !t.houses.some((h) => x > h.x - 16 * u && x < h.x + h.w + 16 * u && y > h.top - h.rise - (h.chimney ? h.rise * 0.2 : 0) - 14 * u);
  const field = around ? { x: b.x0, y: b.y0, w: b.w, h: Math.max(1, hz * 0.76 - b.y0) } : { x: 0, y: 0, w: W, h: hz * 0.76 }, area = field.w * field.h / (W * hz * 0.76);
  const many = (t.portrait ? 90 : 150) * (around ? Math.min(2, Math.max(0, area - 1)) : 1), coils = sky.eddies.filter((e) => e.x > field.x && e.x < field.x + field.w && e.y > field.y && e.y < field.y + field.h);
  for (let i = 0; flow.length < many && i < 8 * many; i++) {
    const e = coils.length && i % 2 === 0 ? pick(rand, coils) : null, a = rand() * 6.283, r = Math.sqrt(rand()) * (e?.r ?? 0) * 1.3;
    const x = e ? e.x + Math.cos(a) * r : field.x + rand() * field.w, y = e ? e.y + Math.sin(a) * r : field.y + rand() * field.h, line = trace(x, y, 130 * u, 9 * u);
    let ok = true;
    for (let k = 0; ok && k < line.length; k += 2) ok = own(line[k]!, line[k + 1]!) && open(line[k]!, line[k + 1]!) && Math.hypot(line[k]! - sky.moon.x, line[k + 1]! - sky.moon.y) > sky.moon.r * 1.2;
    if (ok) { const [c] = tint(x, y); flow.push({ line, width: (6.5 + rand() * 3) * u, color: mix(c, PALE[1]!, 0.3), phase: rand(), speed: 0.09 + rand() * 0.06 }); }
  }
  // The light of a star on the edge turns on both sides of it.
  const shines = (s: Star) => { const r = s.r * 2.8; return around ? b.takes(s.x, s.y, r) && !(s.x > r && s.x < W - r && s.y > r) : s.x > -r && s.x < W + r && s.y > -r; };
  return {
    leaves: [], glows: sky.stars.filter((s) => shines(s) && open(s.x, s.y) && Array.from({ length: 12 }, (_, i) => i * 0.5236).every((a) => open(s.x + Math.cos(a) * s.r * 2.8, s.y + Math.sin(a) * s.r * 2.8))), flow,
    room: [GOLD[2]!, GOLD[1]!, hex("#c97a20")], wash: [hex("#3f668a"), hex("#66724f"), hex("#345a92")],
  };
}

/** Rings of short arcs around a bright heart. */
function star(b: Board, rand: Rand, s: Star, u: number): void {
  const arc = (r: number, a: number, span: number) => { const n = 5, l: number[] = []; for (let i = 0; i < n; i++) { const q = a + span * (i / (n - 1) - 0.5); l.push(s.x + Math.cos(q) * r, s.y + Math.sin(q) * r); } return l; };
  for (const [k, list] of [[2.5, [GOLD[3]!, PALE[4]!, GOLD[1]!]], [1.75, [GOLD[0]!, GOLD[1]!, PALE[3]!]]] as const) {
    const r = s.r * k, span = Math.min(1.1, 34 * u / r);
    for (let a = rand(); a < 6.283 + 0.2; a += span * 0.86) if (rand() < 0.88) b.stroke(arc(r + (rand() - 0.5) * s.r * 0.3, a, span), (7 + rand() * 3) * u, vary(pick(rand, list), rand, 12), { dry: 0.25, with: vary(pick(rand, list), rand, 12) });
  }
  dab(b, s.x, s.y, s.r * 1.9, s.r * 1.8, 0.5, 0, hex("#fff0ac"), { dry: 0, fray: 0.1, taper: [1, 1] });
  for (let r = s.r * 0.95; r > 4 * u; r -= 5.5 * u) for (let a = rand(); a < 6.4; a += Math.min(2, 15 * u / Math.max(4 * u, r)))
    b.stroke(arc(r, a, Math.min(2.4, 20 * u / Math.max(5 * u, r))), 8 * u, vary(mix(hex("#fffbe0"), GOLD[2]!, r / s.r), rand, 7), { dry: 0.08, with: hex("#fff3b8") });
}

function crescent(b: Board, rand: Dice, m: Star, u: number): void {
  const bx = m.x + m.r * 0.52, by = m.y - m.r * 0.3, br = m.r * 0.92;
  const inside = (x: number, y: number) => Math.hypot(x - m.x, y - m.y) < m.r * 0.97 && Math.hypot(x - bx, y - by) > br * 1.02;
  scatter(rand, m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r, 8 * u, (x, y) => {
    if (!inside(x, y)) return;
    const a = Math.atan2(y - m.y, x - m.x), r = Math.hypot(x - m.x, y - m.y), l: number[] = [];
    for (let i = -2; i <= 2; i++) { const q = a + i * 6 * u / r; const px = m.x + Math.cos(q) * r, py = m.y + Math.sin(q) * r; if (inside(px, py)) l.push(px, py); }
    if (l.length > 3) b.stroke(l, (8 + rand() * 3) * u, vary(pick(rand, [GOLD[0]!, GOLD[1]!, hex("#f4a52a"), GOLD[2]!]), rand, 10), { with: GOLD[3]!, dry: 0.08 });
  });
  // the two edges
  const edge = (cx: number, cy: number, r: number, keep: (x: number, y: number) => boolean, c: Rgb) => {
    for (let a = 0; a < 6.283; a += 0.3) { const l: number[] = []; for (let i = 0; i < 5; i++) { const q = a + i * 0.1, x = cx + Math.cos(q) * r, y = cy + Math.sin(q) * r; if (keep(x, y)) l.push(x, y); } if (l.length > 3) b.stroke(l, 5 * u, vary(c, rand, 10), { dry: 0.15, taper: [0.8, 0.7] }); }
  };
  edge(m.x, m.y, m.r * 0.96, (x, y) => Math.hypot(x - bx, y - by) > br, hex("#ffe37a"));
  edge(bx, by, br, (x, y) => Math.hypot(x - m.x, y - m.y) < m.r * 0.98, hex("#e8901f"));
}

function house(b: Board, rand: Dice, t: Town, h: House, [wall, shade]: readonly [Rgb, Rgb]): void {
  const { u, horizon: hz } = t, roof = pick(rand, ROOFS), spire = h.rise > h.w * 1.6;
  if (h.chimney) {
    const cx = h.x + h.w * h.chimney, cw = Math.min(15 * u, h.w * 0.16), ct = h.top - h.rise * 1.1;
    hatch(b, rand, [cx, h.top, cx, ct, cx + cw, ct, cx + cw, h.top], 1.57, 8 * u, 30 * u, () => [vary(shade, rand, 8), vary(roof, rand, 8)]);
    outline(b, rand, [cx, h.top, cx, ct, cx + cw, ct, cx + cw, h.top], 3.4 * u, u);
  }
  const line = roofline(h), upright = h.roof === "step" || h.roof === "bell";
  hatch(b, rand, [...line, h.x + h.w, h.top + 3 * u, h.x, h.top + 3 * u], 0, 14 * u, 80 * u, () => [upright ? wall : mix(roof, shade, 0.4), shade], { dry: 0, fray: 0.1, taper: [1, 1] }, 0.05);
  hatch(b, rand, [...line, h.x + h.w, h.top + 5 * u, h.x, h.top + 5 * u], upright || spire ? 1.57 : rand() < 0.5 ? 0.95 : -0.95, (h.display ? 12 : 9) * u, 34 * u, () => {
    const c = upright ? wall : mix(roof, h.display ? shade : BLUE[1]!, h.display ? 0.5 : 0.15);
    return [vary(c, rand, 12), vary(mix(c, PALE[2]!, h.display ? 0.12 : 0.25), rand, 12)];
  }, { dry: 0.2 }, 0.5);
  // walls in short touches, upright and across, as he built them
  hatch(b, rand, [h.x, hz + 2 * u, h.x, h.top - 3 * u, h.x + h.w, h.top - 3 * u, h.x + h.w, hz + 2 * u], 1.57, 26 * u, 160 * u, () => [wall, shade], { dry: 0, fray: 0.1, taper: [1, 1] }, 0.05);
  hatch(b, rand, [h.x, hz + 2 * u, h.x, h.top, h.x + h.w, h.top, h.x + h.w, hz + 2 * u], 1.57, (h.display ? 15 : 11) * u, (h.display ? 54 : 36) * u, () => [vary(mix(wall, shade, rand()), rand, h.display ? 8 : 12), vary(mix(shade, wall, rand()), rand, 9)], { dry: 0.18 });
  scatter(rand, h.x + 8 * u, h.top + 8 * u, h.x + h.w - 8 * u, hz, (h.display ? 25 : 20) * u, (x, y) => {
    const len = Math.min((20 + rand() * 18) * u, Math.min(x - h.x, h.x + h.w - x) * 1.8);
    if (len > 7 * u && rand() < 0.6) dab(b, x, y, len, (6.5 + rand() * 3) * u, rand() < 0.6 ? (rand() - 0.5) * 0.3 : 1.57, 0.05, vary(mix(wall, rand() < 0.3 ? PALE[2]! : shade, h.display ? 0.16 : 0.34), rand, 10), { dry: 0.35, alpha: 0.85 });
  }, 15 * u);
  for (const p of h.panes) {
    if (rand() < (h.display ? 0.3 : 0.1)) continue;
    dab(b, p.x, p.y, p.h * 1.15, p.w * 1.05, 1.57 + (rand() - 0.5) * 0.08, 0, vary(mix(shade, LINE, h.display ? 0.4 : 0.6), rand, 7), { with: vary(shade, rand, 8), dry: 0.08, alpha: h.display ? 0.75 : 0.95 });
  }
  if (h.display) facade(b, rand, t, h, wall, shade);
  outline(b, rand, [h.x, hz, h.x, h.top, ...line.slice(2, -2), h.x + h.w, h.top, h.x + h.w, hz], (h.display ? 5.6 : 4.4) * u, u);
  outline(b, rand, [h.x - 2 * u, h.top, h.x + h.w + 2 * u, h.top], (h.display ? 5 : 4) * u, u);
}

/** What makes a tall house a house: courses between its storeys, a lit door. */
function facade(b: Board, rand: Rand, t: Town, h: House, wall: Rgb, shade: Rgb): void {
  const { u, horizon: hz } = t, tall = hz - h.top;
  for (const f of [0.17, 0.86]) for (let x = h.x + 4 * u; x < h.x + h.w - 20 * u; x += 34 * u)
    dab(b, x + 20 * u, h.top + tall * f + (rand() - 0.5) * 3 * u, 44 * u, (6 + rand() * 3) * u, (rand() - 0.5) * 0.05, 0, vary(mix(wall, PALE[2]!, 0.3), rand, 10), { with: shade, dry: 0.3 });
  const door = h.x + h.w * (0.3 + rand() * 0.4), wide = 24 * u, high = Math.min(50 * u, tall * 0.1);
  hatch(b, rand, [door - wide / 2, hz, door - wide / 2, hz - high * 0.7, door, hz - high, door + wide / 2, hz - high * 0.7, door + wide / 2, hz], 1.57, 8 * u, high, () => [vary(pick(rand, GOLD), rand, 12), GOLD[3]!], { dry: 0.08 });
  outline(b, rand, [door - wide / 2, hz, door - wide / 2, hz - high * 0.7, door, hz - high, door + wide / 2, hz - high * 0.7, door + wide / 2, hz], 3.6 * u, u);
  for (const f of [0.14, 0.86]) if (Math.abs(h.x + h.w * f - door) > wide * 1.4) {
    const x = h.x + h.w * f;
    dab(b, x, hz - high * 0.5, high * 0.62, 17 * u, 1.57, 0, vary(GOLD[1]!, rand, 14), { with: GOLD[3]!, dry: 0.1 });
    outline(b, rand, [x - 9 * u, hz - high * 0.18, x - 9 * u, hz - high * 0.84, x + 9 * u, hz - high * 0.84, x + 9 * u, hz - high * 0.18, x - 9 * u, hz - high * 0.18], 2.8 * u, u);
  }
}

/** The dark line around a form, laid in overlapping lengths by a steady but
 *  human hand. */
function outline(b: Board, rand: Rand, path: readonly number[], width: number, u: number): void {
  const at: number[] = [0];
  for (let i = 2; i < path.length; i += 2) at.push(at[at.length - 1]! + Math.hypot(path[i]! - path[i - 2]!, path[i + 1]! - path[i - 1]!));
  const total = at[at.length - 1]!, o = () => (rand() - 0.5) * 2.2 * u;
  const point = (s: number): [number, number] => {
    let i = 1;
    while (i < at.length - 1 && at[i]! < s) i++;
    const k = Math.min(1, Math.max(0, (s - at[i - 1]!) / Math.max(1e-6, at[i]! - at[i - 1]!)));
    return [path[i * 2 - 2]! + (path[i * 2]! - path[i * 2 - 2]!) * k, path[i * 2 - 1]! + (path[i * 2 + 1]! - path[i * 2 - 1]!) * k];
  };
  for (let s = 0; s < total;) {
    const l = Math.min(total - s, (46 + rand() * 50) * u), end = Math.min(total, s + l + 6 * u), line: number[] = [];
    // Through every corner on the way, so the line turns with the form.
    for (const v of [s, ...at.filter((a) => a > s + 3 * u && a < end - 3 * u), (s + end) / 2, end].sort((p, q) => p - q)) { const [x, y] = point(v); line.push(x + o() * 0.5, y + o() * 0.5); }
    b.stroke(line, width * (0.75 + rand() * 0.5), vary(LINE, rand, 6), { dry: 0.18, with: INK, fray: 0.3, taper: [0.9, 0.8] });
    s += l;
  }
}

/** A cypress: tongues of dark green flame that lick upwards and lean together. */
function cypress(b: Board, rand: Rand, x: number, base: number, tall: number, wide: number, u: number): void {
  const half = (v: number) => wide * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.93 + 0.07)), 0.8) * (1 - v * 0.42) * (0.9 + 0.13 * Math.sin(v * 23));
  const lean = (v: number) => Math.sin(v * 4.4 + 0.6) * wide * 0.13 * v;
  const colors = [hex("#16302a"), hex("#0f1f26"), hex("#27452c"), hex("#1d2b1c"), hex("#3a5a34"), hex("#1a2540")];
  const lick = (v0: number, off: number, len: number, w: number, c: Rgb, d: Rgb) => {
    const l: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const v = v0 + len * i / 6, o = off * (1 - i / 6 * 0.35) + Math.sin(v * 19 + off * 4) * 0.12;
      if (v > 1) break;
      l.push(x + lean(v) + o * half(Math.min(0.985, v)), base - v * tall);
    }
    if (l.length > 3) b.stroke(l, w, c, { with: d, dry: 0.16, taper: [0.9, 0.35], fray: 1.2 });
  };
  const n = Math.round(tall * wide / (150 * u * u));
  for (let i = 0; i < n; i++) lick(rand() * 0.97 - 0.02, (rand() * 2 - 1) * 0.95, 0.09 + rand() * 0.1, (13 + rand() * 7) * u, vary(pick(rand, colors.slice(0, 4)), rand, 6), pick(rand, colors));
  for (let i = 0; i < n * 0.55; i++) lick(rand() * 0.94, (rand() * 2 - 1) * 1.02, 0.06 + rand() * 0.08, (5 + rand() * 4) * u, vary(pick(rand, [colors[4]!, hex("#55703a"), hex("#7a7a3e"), colors[2]!, hex("#2f5a6a"), LINE]), rand, 9), pick(rand, colors));
}

function boats(b: Board, rand: Rand, x: number, y: number, u: number): void {
  for (const [dx, dy, s] of [[0, -14, 0.86], [70, 8, 1]] as const) {
    const cx = x + dx * u, cy = y + dy * u, w = 92 * u * s, line = (k: number) => [cx - w * 0.5, cy - 15 * u * s * k, cx - w * 0.25, cy + (7 - 6 * k) * u * s, cx + w * 0.22, cy + (7 - 6 * k) * u * s, cx + w * 0.5, cy - 12 * u * s * k];
    b.stroke([cx - w * 0.44, cy + 13 * u, cx + w * 0.44, cy + 13 * u], 9 * u, INK, { dry: 0.4, alpha: 0.8 });
    b.stroke(line(0.4), 17 * u * s, vary(hex("#2c5a62"), rand, 10), { with: hex("#17324a"), dry: 0.08, taper: [0.6, 0.6], fray: 0.2 });
    b.stroke(line(1), 5 * u, vary(hex("#c98a3c"), rand, 12), { dry: 0.2, fray: 0.2 });
    b.stroke([cx + w * 0.05, cy, cx + w * 0.09, cy - 74 * u * s], 3.6 * u, LINE, { dry: 0.05, fray: 0.1 });
  }
}

function walkers(b: Board, rand: Rand, x: number, y: number, tall: number): void {
  const s = tall / 100;
  for (const i of [0, 1]) {
    const px = x + (i ? 15 : -13) * s, head = y - (i ? 76 : 86) * s;
    if (i) b.stroke([px, head + 12 * s, px + s, y - 42 * s, px + 3 * s, y - 5 * s], 25 * s, hex("#3a5f96"), { with: hex("#7f9fc0"), dry: 0.1, taper: [0.6, 1.4], fray: 0.15 });
    else {
      dab(b, px - 4 * s, y - 17 * s, 36 * s, 8 * s, 1.52, 0, LINE, { dry: 0.05 });
      dab(b, px + 5 * s, y - 17 * s, 36 * s, 8 * s, 1.64, 0, LINE, { dry: 0.05 });
      b.stroke([px, head + 10 * s, px, y - 34 * s], 23 * s, hex("#1a2a52"), { with: hex("#35568a"), dry: 0.08, taper: [0.8, 1.05], fray: 0.15 });
    }
    dab(b, px, head + 2 * s, 14 * s, 11 * s, 1.57, 0, hex("#b08a58"), { dry: 0 });
    dab(b, px, head - 5 * s, 25 * s, 7 * s, 0.05, 0.05, vary(hex(i ? "#e8c65a" : "#3c3a34"), rand, 8), { dry: 0 });
  }
}
