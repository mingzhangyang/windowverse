// The painting by night: everything that changes while the show plays.
//
// The picture itself is dry. Light is added to it the way a painter would,
// one stroke at a time: a lit room is a touch of ochre, a letter is written
// with the brush, its glow is warmer strokes on the wall and its reflection
// is broken bars on the water. Nothing here is blurred, added or shaded.
import type { City } from "../../city/city";
import type { ScheduleAt } from "../../animation/schedule";
import type { PlaybackUnit } from "../../engine";
import type { GlyphSnapshot } from "../../glyph/glyph";
import { alignedRowStarts } from "../../mapping/rows";
import { facadeColumns, scrollOffsetAt, widestDisplayBuilding } from "../../mapping/scroll";
import type { FrameResult } from "../renderer";
import { DISPLAY_WEATHER_ALPHA, WEATHER_STYLES, particleOverDisplay, weatherParticlesAt, type WeatherField } from "../weather";
import { dab, hex, mix, vary, type Rgb } from "./board";
import type { Grid } from "./letters";
import type { Painted, Scene, View } from "./scene";
import { writingOf, type Letter, type Writing } from "./script";
import { Album, Sheet, strokes } from "./sheet";
import type { Lens, Pane, Town } from "./town";

type Ctx = CanvasRenderingContext2D;
/** `at`: the unit being written, and how far it is. */
export interface LightFrame { frame: FrameResult; timeMs: number; quality: 0 | 1 | 2; field: WeatherField | null; at?: ScheduleAt | undefined }
export interface Script { units: readonly PlaybackUnit[]; glyph: (g: string) => GlyphSnapshot | undefined; grids: readonly Grid[] }

/** The squares in which light is gathered, in picture units. */
const GRID = 26;
const CREAM: Rgb = [255, 247, 222];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const css = (c: string): Rgb => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (m) return hex(m[1]!.length === 3 ? "#" + [...m[1]!].map((d) => d + d).join("") : c.trim());
  const n = c.match(/[\d.]+/g)?.map(Number);
  return n && n.length >= 3 ? [n[0]!, n[1]!, n[2]!] : [255, 226, 150];
};

interface Cell { x: number; y: number; wall: Wall; at: number; own: number; pick: number }
/** A wall's letters: `on` is the light of each cell, with two empty cells all around. */
interface Wall { index: number; grid: Grid; stride: number; px: number; py: number; on: Float32Array; edge: { left: number; right: number } }

/** Ways a stroke can run, and the brushes there are for each. */
const WAYS = 8, SPOT = WAYS, KINDS = 2, TONES = 3, LENGTHS = 3;
/** Painted rooms of each brightness. */
const ROOMS = 8;
/** The neighbours that say how a cell's stroke runs. */
const AROUND: readonly (readonly [number, number, number])[] = Array.from({ length: 25 }, (_, i) => [i % 5 - 2, Math.floor(i / 5) - 2, 0] as const)
  .filter(([x, y]) => x || y).map(([x, y]) => [x, y, 1 / (x * x + y * y)] as const);

/** Where a page larger than the stage looks at the picture: all of it, and the
 *  part the stage covers. */
export interface Page { view: View; bare: View }
type Unseen = (x: number, y: number, reach: number) => boolean;

export class Light {
  private readonly cells = new Map<string, Cell>();
  private readonly walls: Wall[] = [];
  private readonly inks = new Map<string, Sheet>();
  private readonly drawn = new Map<string, { album: Album; px: number; py: number }>();
  private readonly writings = new Map<number, Writing>();
  private readonly gx: number;
  private readonly gy: number;
  private readonly glow: Float32Array;
  private readonly soft: Float32Array;
  private readonly column: Float32Array;
  private readonly rooms: Sheet;
  private readonly wash: Sheet;
  private readonly bars = new Map<string, Sheet>();
  /** what moves in the sky of the stage, and in the sky around it */
  private readonly skies: { scene: Scene; strokes: Sheet | null }[] = [];
  private readonly halo: () => Sheet;
  private readonly leaf: Sheet | null;
  private rain: Sheet | null = null;
  private snow: Sheet | null = null;
  private fog: Sheet | null = null;
  private sparks = new Map<string, [Sheet, Sheet]>();
  private readonly fronts: { minX: number; minY: number; maxX: number; maxY: number }[];

  constructor(private readonly theme: string, private readonly city: City, private readonly town: Town, private readonly lens: Lens, private readonly script: Script, private readonly painted: Omit<Painted, "data">, private readonly scale: number) {
    const { W, H, u, houses } = town, { scene } = painted, g = GRID * u;
    this.gx = Math.ceil(W / g) + 2; this.gy = Math.ceil(H / g) + 2;
    this.glow = new Float32Array(this.gx * this.gy);
    this.soft = new Float32Array(this.gx * this.gy);
    this.column = new Float32Array(this.gx);
    for (const grid of script.grids) {
      const b = city.buildings.find((c) => c.id === grid.id)!, stride = grid.cols + 4, house = houses.find((h) => h.id === b.id);
      const wall: Wall = { index: this.walls.length, grid, stride, px: grid.px, py: grid.py, on: new Float32Array(stride * (grid.rows + 4)), edge: { left: house?.x ?? 0, right: house ? house.x + house.w : W } };
      this.walls.push(wall);
      for (const w of b.windows) {
        const at = (w.row + 2) * stride + w.col + 2, n = Math.imul((w.row >> 1) * 97 + Math.floor(w.col / 3) * 13 + this.walls.length, 0x9e3779b1);
        this.cells.set(`${b.id}:${w.row}:${w.col}`, { x: grid.x0 + w.col * grid.px, y: grid.y0 + w.row * grid.py, wall, at, own: w.row * grid.cols + w.col, pick: (n ^ n >>> 15 ^ Math.imul(at, 0x85ebca6b) >>> 27) >>> 0 });
      }
    }
    this.fronts = houses.map((h) => ({ minX: h.x, maxX: h.x + h.w, minY: h.top - h.rise * 0.6, maxY: lens.horizon }));

    // A room: two or three touches, sometimes with a frame. A dim room is
    // painted in a darker colour, not in thinner paint.
    const [pane, lamp, shade] = scene.room, night: Rgb = [26, 30, 52];
    this.rooms = new Sheet(ROOMS * 3, 24 * u, 34 * u, scale, "room", (b, i, x, y, rand) => {
      const k = i % ROOMS, dim = [0.46, 0.2, 0][Math.floor(i / ROOMS)]!, at = (c: Rgb) => mix(c, mix(shade, night, 0.5), dim);
      const w = 13 * u, h = 23 * u, c = at(mix(lamp, k % 3 === 0 ? pane : shade, k % 3 === 1 ? 0 : rand() * 0.45));
      dab(b, x, y, h * 1.12, w, 1.57 + (rand() - 0.5) * 0.08, 0, vary(c, rand, 12), { with: at(shade), dry: 0.02, fray: 0.2, taper: [0.95, 0.95] });
      dab(b, x + (rand() - 0.5) * 3 * u, y + h * (rand() * 0.24 - 0.02), h * 0.6, w * 0.55, 1.57, 0, vary(at(mix(pane, CREAM, 0.15)), rand, 10), { with: at(lamp), dry: 0.12 });
      if (k % 4 !== 3) dab(b, x, y, h, 1.9 * u, 1.57, 0, mix(shade, night, 0.7), { dry: 0.15, alpha: 0.8, fray: 0.1 });
      if (k % 4 === 1) dab(b, x, y - h * 0.12, w, 1.9 * u, 0, 0, mix(shade, night, 0.7), { dry: 0.15, alpha: 0.8, fray: 0.1 });
    });
    this.wash = strokes(scene.wash, 5, 36 * u, 12 * u, scale, "wash", { dry: 0.42 });
    this.skies.push(this.heaven(scene));
    let halo: Sheet | null = null;
    this.halo = () => halo ??= new Sheet(4, 220, 220, scale * 0.75, "halo", (b, i, x, y, rand) => {
      // Two rings of arcs around a star of radius 30.
      for (const [r, c] of [[50, pane], [72, lamp]] as const) for (let a = rand(); a < 6.4; a += 0.62) {
        if (rand() < 0.3) continue;
        const l: number[] = [];
        for (let k = 0; k < 5; k++) { const q = a + k * 0.12, d = r + (rand() - 0.5) * 2 + i; l.push(x + Math.cos(q) * d, y + Math.sin(q) * d); }
        b.stroke(l, 13, vary(c, rand, 14), { with: CREAM, dry: 0.3 });
      }
    });
    this.leaf = scene.leaves.length ? new Sheet(scene.leaves.length * 6, 26 * u, 26 * u, scale, "leaf", (b, i, x, y, rand) => {
      // Six ways a leaf lies in the air, drawn, not turned.
      const c = scene.leaves[Math.floor(i / 6)]!.color, k = i % 6, edge = k % 3 === 1;
      dab(b, x, y, (edge ? 13 : 16) * u, (edge ? 4.5 : 10) * u, -0.9 + k * 0.52, 0.2, vary(c, rand, 14), { with: vary(mix(c, CREAM, 0.25), rand, 10), dry: 0.08, taper: [0.6, 0.3] });
    }) : null;
  }

  private heaven(scene: Scene): { scene: Scene; strokes: Sheet | null } {
    const { u } = this.town;
    return { scene, strokes: scene.flow.length ? strokes(scene.flow.map((f) => f.color), 1, 40 * u, 8 * u, this.scale, "sky", { dry: 0.22, taper: [0.7, 0.5] }) : null };
  }
  /** What else was painted around the stage. */
  around(scene: Scene): void { this.skies[1] = this.heaven(scene); }

  /** Draw onto a context whose unit is the picture's. With `page`, draw what
   *  a larger page shows around the stage: most of the show is not there. */
  draw(ctx: Ctx, f: LightFrame, page?: Page): void {
    const unseen: Unseen = page ? (x, y, reach) => {
      const { bare: b, view: v } = page;
      return x > b.left + reach && x < b.right - reach && y > b.top + reach && y < b.bottom - reach || x < v.left - reach || x > v.right + reach || y < v.top - reach || y > v.bottom + reach;
    } : () => false;
    const { town, painted, lens, gx, gy, glow, column } = this, { u, horizon: hz } = town, { frame, timeMs, quality } = f, t = timeMs / 1000, g = GRID * u;
    ctx.imageSmoothingEnabled = true;
    glow.fill(0); column.fill(0);
    if (quality < 2) for (const s of page ? this.skies : this.skies.slice(0, 1)) this.air(ctx, t, s.scene, s.strokes, unseen);
    const fw = frame.firework;
    if (fw && !fw.foreground) this.firework(ctx, fw, true, unseen);

    // --- where the writing is ------------------------------------------------
    const written: [Cell, number, string][] = [];
    for (const w of this.walls) w.on.fill(0);
    for (const [key, light] of frame.lit) {
      if (!light.isText || light.brightness <= 0.02) continue;
      const cell = this.cells.get(key);
      if (!cell) continue;
      const v = Math.min(1, light.brightness);
      written.push([cell, v, light.color]);
      cell.wall.on[cell.at] = v;
      // Its light reaches the squares around it.
      const cx = cell.x / g, cy = cell.y / g, ix = Math.floor(cx), iy = Math.floor(cy);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = ix + dx, y = iy + dy;
        if (x >= 0 && y >= 0 && x < gx && y < gy) glow[y * gx + x] = glow[y * gx + x]! + v * (1.5 - Math.hypot(cx - x - 0.5, cy - y - 0.5) * 0.7) * cell.wall.px * cell.wall.py / (g * g);
      }
      column[ix] = column[ix]! + v * cell.wall.px * cell.wall.py / (g * g);
    }
    if (written.length) this.spread();
    const near = (x: number, y: number) => glow[Math.floor(y / g) * gx + Math.floor(x / g)] ?? 0;

    // --- the wall around the writing takes its light ------------------------------
    if (written.length && quality < 2 && !page) for (const p of painted.patches) {
      const v = near(p.x, p.y);
      if (v < 0.07) continue;
      ctx.globalAlpha = Math.min(this.theme === "starry-night" ? 0.42 : 0.3, (v - 0.07) * 1.1) * (0.8 + p.phase * 0.2);
      this.wash.turn(ctx, p.tone * 5 + Math.floor(p.phase * 5), p.x, p.y, p.angle, p.len / (36 * u), p.width / (12 * u));
    }

    // --- rooms ------------------------------------------------------------------------
    const alone = this.alone(frame);
    town.houses.forEach((h, i) => h.panes.forEach((p, k) => {
      if (painted.hidden[i]?.[k]) return;
      let v = alone?.pane === p ? alone.light * p.keys.length : 0;
      for (const key of p.keys) { const light = frame.lit.get(key); if (light && !light.isText) v += light.brightness; }
      v = clamp(v / p.keys.length / (h.display ? 0.34 : 0.26));
      // Rooms behind the writing leave the wall to it.
      if (h.display) v *= clamp(1 - near(p.x, p.y) * 5);
      if (v < 0.06) return;
      // Three paintings of a room, from dim to bright, laid one over the other
      // as its light swells: it never jumps, least of all in a show that is
      // meant to be still.
      const n = (Math.imul(i * 131 + k + 7, 0x9e3779b1) >>> 8) % ROOMS, alpha = Math.min(1, (v - 0.06) * 4.6);
      for (let tone = 0; tone < 3 && !unseen(p.x, p.y, p.h); tone++) {
        const part = tone ? clamp((v - (tone === 1 ? 0.3 : 0.62)) * 5) : 1;
        if (part <= 0.01) break;
        ctx.globalAlpha = alpha * part;
        this.rooms.lay(ctx, n + tone * ROOMS, p.x, p.y, p.w / (13 * u), p.h / (23 * u));
      }
      const c = Math.floor(p.x / g);
      column[c] = column[c]! + v * 0.05;
    }));

    // --- the writing -------------------------------------------------------------------
    const ink0 = written[0]?.[2];
    // The writing stays on the stage.
    if (page) written.length = 0;
    const units = this.script.units, index = f.at?.segment.index ?? -1, unit = f.at && f.at.phase !== "done" ? units[index] : undefined;
    const claims: Uint8Array[][] = [];
    if (unit && ink0 && !page) {
      const w = this.writing(index);
      if (unit.strip) { if (w.whole) { this.strip(ctx, unit, w, f.at!, ink0, Math.min(1, written.reduce((m, [, v]) => Math.max(m, v), 0) * 1.3)); written.length = 0; } }
      else {
        const next = f.at!.phase === "exit" && unit.triple.exit === "morph" && units[index + 1] && !units[index + 1]!.strip ? this.writing(index + 1) : null;
        const known = next ? [w.claimed, next.claimed] : [w.claimed];
        let all = 0, astray = 0;
        for (const [cell, v] of written) { all += v; if (!known.some((c) => c[cell.wall.index]![cell.own])) astray += v; }
        // Letters on the move are not where they are written.
        if (astray < all * 0.2) {
          claims.push(...known);
          // One word turning into the next: what they share stays, the old
          // strokes go and the new ones come.
          const p = f.at!.progress, stays = (l: Letter, o: Writing | null) => !!o?.letters.some((m) => m.touches === l.touches && m.wall === l.wall && m.row === l.row && m.col === l.col);
          this.letters(ctx, w, ink0, (l) => !next || stays(l, next) ? 1 : clamp(1 - p * 1.7));
          if (next) this.letters(ctx, next, ink0, (l) => stays(l, w) ? 0 : clamp(p * 1.7 - 0.7));
        }
      }
    }
    // Light that belongs to no letter known by its strokes: each cell is one
    // touch of the brush. It runs the way its neighbours
    // run and leans on them, so two rows of cells make one broad stroke.
    for (const [cell, v, color] of written) {
      const { wall, at, pick } = cell, { on, stride, px, py } = wall;
      if (cell.x < wall.edge.left || cell.x > wall.edge.right || claims.some((c) => c[wall.index]![cell.own])) continue;
      let most = v, mass = v, cx = 0, cy = 0, xx = 0, yy = 0, xy = 0;
      for (const [dx, dy, w] of AROUND) {
        const n = on[at + dy * stride + dx]!;
        if (!n) continue;
        const k = n * w, x = dx * px, y = dy * py;
        most = Math.max(most, n);
        mass += k; cx += k * x; cy += k * y; xx += k * x * x; yy += k * y * y; xy += k * x * y;
      }
      cx /= mass; cy /= mass;
      // The spread about their middle, not about this cell: two full rows are a level stroke.
      xx = xx / mass - cx * cx; yy = yy / mass - cy * cy; xy = xy / mass - cx * cy;
      // A cell the letter only grazes gives way to its neighbours.
      const part = v / most;
      if (part < 0.42) continue;
      const alpha = Math.min(1, v * 1.12) * Math.min(1, (part - 0.34) * 2.6);
      let way = SPOT, long = 0, x = cell.x, y = cell.y;
      if (mass > v) {
        const both = (d: number) => on[at - d]! > most * 0.4 && on[at + d]! > most * 0.4, level = both(1), plumb = both(stride);
        // Rows packed close say nothing about direction: then the cell's own row or column does.
        let lean = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-6), angle = Math.atan2(2 * xy, xx - yy) / 2;
        if (lean < 0.3 && level !== plumb) { lean = 1; angle = level ? 0 : Math.PI / 2; }
        if (lean > 0.16) {
          way = Math.round(angle / Math.PI * WAYS + WAYS) % WAYS;
          const q = way / WAYS * Math.PI, ax = Math.cos(q), ay = Math.sin(q), across = -cx * ay + cy * ax;
          x += -ay * across * 0.55; y += ax * across * 0.55;
          // Where both ends run on, the stroke is long. At an end the brush lifts.
          const runs = (d: number) => { const s = Math.round(ay * d) * stride + Math.round(ax * d); return on[at + s]! > most * 0.4 && on[at - s]! > most * 0.4; };
          if (runs(1.2)) long = runs(2) ? 2 : 1;
        } else { x += cx * 0.25; y += cy * 0.25; }
      }
      const tone = pick % 100 < 58 ? 0 : pick % 100 < 90 ? 1 : 2;
      ctx.globalAlpha = alpha;
      this.ink(color, px, py).lay(ctx, ((way * LENGTHS + long) * TONES + tone) * KINDS + at % KINDS, x, y);
    }
    if (fw?.foreground) this.firework(ctx, fw, false, unseen);
    if (fw) for (const s of fw.sparks) {
      const c = Math.floor((lens.flat.ox + s.x * lens.flat.sx) / g);
      if (c >= 0 && c < gx) column[c] = column[c]! + Math.min(1, s.a) * 0.022;
    }

    // --- its light on the water -----------------------------------------------------------
    const ink = this.barsFor(ink0 ?? fw?.color ?? null), deep = town.H - hz;
    for (let i = 0; i < painted.bars.length; i += quality + 1) {
      const p = painted.bars[i]!;
      if (unseen(p.x, p.y, p.len)) continue;
      const c = p.x / g - 0.5, a = Math.floor(c), k = (p.y - hz) / deep;
      const v = (column[a] ?? 0) * (1 - c + a) + (column[a + 1] ?? 0) * (c - a);
      // Strong light reaches further down the picture.
      const alpha = clamp(v * 1.35 - k * 0.72) * (1 - k * 0.5) * (0.74 + 0.26 * Math.sin(t * (0.7 + p.phase * 0.12) + p.phase));
      if (alpha < 0.04) continue;
      ctx.globalAlpha = Math.min(0.88, alpha);
      ink.turn(ctx, p.tone * 5 + i % 5, p.x + Math.sin(t * 0.55 + p.y / u * 0.03 + p.phase * 0.3) * (1.5 + k * 5) * u, p.y, p.angle, p.len / (34 * u) * (0.94 + 0.06 * Math.sin(t * 0.9 + p.phase)), p.width / (7 * u));
    }
    if (this.leaf) this.leaves(ctx, t, quality, unseen);
    if (f.field) this.weather(ctx, f.field, timeMs, unseen, page?.view);
    ctx.globalAlpha = 1;
  }

  /** The show opens on a single lit home. The painting has fewer windows than
   *  the city, so the light may be nobody's: it goes to the window next to it. */
  private alone(frame: FrameResult): { pane: Pane; light: number } | null {
    let key = "", light = 0;
    for (const [k, l] of frame.lit) if (!l.isText && l.brightness > 0.05) { if (key) return null; key = k; light = l.brightness; }
    if (!key) return null;
    const { town, lens, painted } = this, b = this.city.buildings.find((v) => key.startsWith(v.id + ":")), w = b?.windows.find((v) => `${b.id}:${v.row}:${v.col}` === key), i = town.houses.findIndex((h) => h.id === b?.id);
    if (!b || !w || i < 0 || town.houses[i]!.panes.some((p) => p.keys.includes(key))) return null;
    const x = lens.ox + (b.x + w.x + w.width / 2) * lens.sx, y = lens.horizon - (b.height - w.y - w.height / 2) * lens.sy;
    let pane: Pane | null = null, best = Infinity;
    town.houses[i]!.panes.forEach((p, k) => { const d = Math.hypot(p.x - x, p.y - y); if (!painted.hidden[i]?.[k] && d < best) { best = d; pane = p; } });
    return pane && { pane, light };
  }

  private writing(index: number): Writing {
    let w = this.writings.get(index);
    if (!w) this.writings.set(index, w = writingOf(this.script.units[index]!, this.script.grids, this.script.glyph));
    return w;
  }

  /** Letters that stand on their wall, each stroke as bright as its cells. */
  private letters(ctx: Ctx, w: Writing, color: string, gain: (l: Letter) => number): void {
    for (const l of w.letters) {
      const k = gain(l);
      if (k <= 0) continue;
      const { on, stride, px, py, grid } = this.walls[l.wall]!, x0 = grid.x0 + l.col * px, y0 = grid.y0 + l.row * py;
      const { album, px: w, py: h } = this.album(l, px, py, color);
      l.touches.forEach((t, i) => {
        let v = 0;
        for (let k = 0; k < t.cells.length; k += 2) v += on[(l.row + t.cells[k]! + 2) * stride + l.col + t.cells[k + 1]! + 2]!;
        v = Math.min(1, v / t.full * 1.3) * k;
        if (v > 0.03) { ctx.globalAlpha = v; album.lay(ctx, i, x0, y0, px / w, py / h); }
      });
    }
  }

  /** A line that travels: across the houses, or up and down the widest. */
  private strip(ctx: Ctx, unit: PlaybackUnit, w: Writing, at: ScheduleAt, color: string, alpha: number): void {
    const strip = unit.strip!, across = strip.horizontal, offset = scrollOffsetAt(at.phase === "hold" ? at.progress : 1, unit.scrollDirection ?? "rtl", across ? strip.cols : strip.rows, unit.scrollFacadeLen ?? 0);
    const { buildings, offsets } = facadeColumns(this.city), rows = alignedRowStarts(buildings, strip.rows), wide = across ? null : widestDisplayBuilding(this.city);
    const draw = (id: string, col: number, row: number, seen: (l: Letter) => boolean) => {
      const wall = this.walls.find((v) => v.grid.id === id);
      if (!wall) return;
      const { grid, px, py, edge } = wall, top = this.town.houses.find((h) => h.id === id)?.top ?? 0;
      // A line going across runs on from house to house: each keeps to its own
      // columns, or the margins show a second, misplaced piece of the letter next door.
      const left = across ? Math.max(edge.left, grid.x0 - px / 2) : edge.left, right = across ? Math.min(edge.right, grid.x0 + (grid.cols - 0.5) * px) : edge.right;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, this.lens.horizon - top);
      ctx.clip();
      ctx.globalAlpha = alpha;
      for (const l of w.letters) if (seen(l)) {
        const { album, px: w0, py: h0 } = this.album(l, px, py, color);
        l.touches.forEach((t, i) => {
          // The tip of a stroke that belongs to the house next door is no stroke.
          let from = Infinity, to = -Infinity;
          for (let k = 0; k < t.path.length; k += 2) { from = Math.min(from, t.path[k]!); to = Math.max(to, t.path[k]!); }
          from += col + l.col - t.width / 2; to += col + l.col + t.width / 2;
          if (Math.min(to, grid.cols - 0.5) - Math.max(from, -0.5) > Math.min(0.9, (to - from) / 2)) album.lay(ctx, i, grid.x0 + (col + l.col) * px, grid.y0 + (row + l.row) * py, px / w0, py / h0);
        });
      }
      ctx.restore();
    };
    if (across) buildings.forEach((b, i) => draw(b.id, offset - offsets[i]!, rows.get(b.id) ?? 0, (l) => offset + l.col + l.cols > offsets[i]! - 1 && offset + l.col < offsets[i]! + b.windowCols + 1));
    else if (wide) draw(wide.id, Math.floor((wide.windowCols - strip.cols) / 2), offset, (l) => offset + l.row + l.rows > -1 && offset + l.row < wide.windowRows + 1);
  }

  /** A letter's strokes, painted. The same letter twice in a line is painted twice. */
  private album(l: Letter, px: number, py: number, color: string): { album: Album; px: number; py: number } {
    const key = `${l.g}|${l.cols}|${l.twin}|${color}`;
    let d = this.drawn.get(key);
    if (d) return d;
    const ink = css(color), light = mix(ink, CREAM, 0.34), deep = mix(ink, this.deepen(ink), 0.55), edge = 3;
    const lines = l.touches.map((t) => t.path.map((v, i) => v * (i % 2 ? py : px)));
    // Broad as the limb is broad: cells are higher than wide.
    const broad = l.touches.map((t) => { const p = t.path, e = p.length, dx = (p[e - 2]! - p[0]!) * px, dy = (p[e - 1]! - p[1]!) * py, d2 = Math.hypot(dx, dy) || 1; return t.width * Math.hypot(dy / d2 * px, dx / d2 * py); });
    const boxes = lines.map((p, i) => {
      const r = broad[i]! * 0.62 + edge, xs = p.filter((_, k) => k % 2 === 0), ys = p.filter((_, k) => k % 2);
      return [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r] as const;
    });
    d = {
      px, py, album: new Album(this.scale, `pen|${key}`, boxes, (b, i, rand) => {
        const p = lines[i]!, w = broad[i]!, box = boxes[i]!, tone = Math.max(box[2] - box[0], box[3] - box[1]) < w * 3 ? 0 : rand();
        // Set down round and lifted thinner, two colours never quite mixed.
        b.stroke(p, w * (1.02 + rand() * 0.08), vary(tone < 0.6 ? ink : tone < 0.85 ? mix(ink, light, 0.6) : mix(ink, deep, 0.4), rand, 6), { with: vary(rand() < 0.6 ? light : deep, rand, 8), dry: 0.05, fray: 0.14, round: 0.42, taper: [0.9, 0.76] });
      }),
    };
    if (this.drawn.size >= 64) this.drawn.delete(this.drawn.keys().next().value!);
    this.drawn.set(key, d);
    return d;
  }

  /** Let the light reach a little further, softly. */
  private spread(): void {
    const { glow, gx, gy, soft } = this;
    for (let y = 1; y < gy - 1; y++) for (let x = 1; x < gx - 1; x++) {
      const i = y * gx + x;
      soft[i] = glow[i]! * 0.25 + (glow[i - 1]! + glow[i + 1]! + glow[i - gx]! + glow[i + gx]!) * 0.125 + (glow[i - gx - 1]! + glow[i - gx + 1]! + glow[i + gx - 1]! + glow[i + gx + 1]!) * 0.0625;
    }
    glow.set(soft);
  }

  /** The strokes the letters are written with, in one ink. */
  private ink(color: string, px: number, py: number): Sheet {
    let s = this.inks.get(color);
    if (s) return s;
    const ink = css(color), light = mix(ink, CREAM, 0.42), deep = this.deepen(ink), size = Math.max(px, py) * 3.1;
    s = new Sheet((SPOT + 1) * LENGTHS * TONES * KINDS, size, size, this.scale, `ink${color}`, (b, i, x, y, rand) => {
      const way = Math.floor(i / (LENGTHS * TONES * KINDS)), long = Math.floor(i / (TONES * KINDS)) % LENGTHS, c = [ink, light, deep][Math.floor(i / KINDS) % TONES]!, n = (v: number) => (rand() - 0.5) * v;
      const q = way / WAYS * Math.PI, along = Math.hypot(Math.cos(q) * px, Math.sin(q) * py), across = Math.hypot(Math.sin(q) * px, Math.cos(q) * py);
      const style = { with: vary(mix(c, light, 0.45), rand, 8), dry: long ? 0.1 : 0.04, fray: 0.4, taper: [0.95, 0.88] as const };
      if (way === SPOT) dab(b, x, y, Math.max(px, py) * 1.3, Math.min(px, py) * 1.15, 0.9 + n(0.8), 0.05, vary(c, rand, 8), style);
      else dab(b, x + n(px * 0.08), y + n(py * 0.08), long === 2 ? along * 1.9 + across * 1.2 : long ? along * 2.4 : along * 1.1 + across * 0.45, across * (1.02 + rand() * 0.12), q + n(0.1), n(0.08), vary(c, rand, 8), style);
    });
    if (this.inks.size > 8) this.inks.clear();
    this.inks.set(color, s);
    return s;
  }
  /** The same ink with less white in it. */
  private deepen(c: Rgb): Rgb { return mix(c, [c[0] * 0.98, c[1] * 0.72, c[2] * 0.5], 0.62); }

  private barsFor(color: string | null): Sheet {
    const key = color ?? "", s = this.bars.get(key);
    if (s) return s;
    const { u } = this.town, [, lamp] = this.painted.scene.room, c = color ? mix(css(color), lamp, 0.35) : lamp;
    const made = strokes([mix(c, CREAM, 0.35), c, this.deepen(c)], 5, 34 * u, 7 * u, this.scale, `bars${key}`, { dry: 0.34 });
    if (this.bars.size > 6) this.bars.clear();
    this.bars.set(key, made);
    return made;
  }

  /** The current of the sky, and the light turning around its stars. */
  private air(ctx: Ctx, t: number, { flow, glows }: Scene, sky: Sheet | null, unseen: Unseen): void {
    const { u } = this.town;
    if (sky) flow.forEach((s, i) => {
      const n = s.line.length / 2 - 1, p = (t * s.speed + s.phase) % 1, at = p * n, k = Math.min(n - 1, Math.floor(at)), v = at - k;
      const x0 = s.line[k * 2]!, y0 = s.line[k * 2 + 1]!, x1 = s.line[k * 2 + 2]!, y1 = s.line[k * 2 + 3]!;
      if (unseen(x0, y0, 40 * u)) return;
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * p) * 1.6);
      sky.turn(ctx, i, x0 + (x1 - x0) * v, y0 + (y1 - y0) * v, Math.atan2(y1 - y0, x1 - x0), 1, s.width / (8 * u));
    });
    glows.forEach((s, i) => {
      if (unseen(s.x, s.y, s.r * 4)) return;
      const breath = 0.5 + 0.5 * Math.sin(t * 0.8 + s.phase), k = s.r / 30 * (0.97 + breath * 0.07);
      ctx.globalAlpha = 0.45 + breath * 0.45;
      this.halo().turn(ctx, i % 4, s.x, s.y, t * 0.09 + s.phase, k);
    });
  }

  /** Leaves let go one by one and swing down to the ground. */
  private leaves(ctx: Ctx, t: number, quality: number, unseen: Unseen): void {
    const { H, u, keep } = this.town;
    this.painted.scene.leaves.forEach((s, i) => {
      if (i % (quality + 1)) return;
      const ground = H * (0.955 + 0.035 * s.phase), pace = (62 + 30 * s.phase) * u, rest = 3, wait = 2 + s.phase * 7;
      const fall = (ground - s.y) / pace, cycle = wait + fall + rest, now = (t + s.phase * cycle) % cycle, turnOf = Math.floor((t + s.phase * cycle) / cycle);
      if (now < wait) return;
      const q = Math.min(1, (now - wait) / fall), swing = q * fall * 1.7 + s.phase * 6 + turnOf, down = s.y + (ground - s.y) * q;
      const drift = Math.sin(swing) * 26 * u * Math.min(1, q * 6), side = s.x < keep.min ? -1 : 1;
      let x = s.x + drift + side * 14 * u * q;
      // Never across the writing.
      if (down < this.lens.horizon) x = side < 0 ? Math.min(x, keep.min + 20 * u) : Math.max(x, keep.max - 20 * u);
      if (unseen(x, down, 40 * u)) return;
      ctx.globalAlpha = Math.min(1, (now - wait) * 3, Math.max(0, (cycle - now) / 1.2));
      const pose = q >= 1 ? turnOf % 2 * 3 : Math.floor(((swing / 6.283) % 1 + 1) % 1 * 6);
      this.leaf!.lay(ctx, i * 6 + pose, x, down - Math.abs(Math.cos(swing)) * 5 * u, s.size / (12 * u));
    });
  }

  private weather(ctx: Ctx, field: WeatherField, timeMs: number, unseen: Unseen, view?: View): void {
    const { W, H, u } = this.town, rain = field.kind !== "snow", fog = field.kind === "fog";
    // On a larger page the same weather falls beside, above and below the
    // stage: what leaves one field enters the next.
    const wide = W * (fog ? 1.4 : rain ? 1.05 : 1.04), high = H * (rain ? 1.12 : 1.08), tiles: [number, number][] = [];
    if (!view) tiles.push([0, 0]);
    else for (let j = fog ? 0 : Math.floor(view.top / high); j <= (fog ? 0 : Math.floor(view.bottom / high)); j++)
      for (let i = Math.floor((view.left / W + 0.2) / (wide / W)); i <= Math.floor((view.right / W + 0.2) / (wide / W)); i++) tiles.push([i * wide, j * high]);
    if (fog) {
      this.fog ??= strokes([mix(this.painted.scene.wash[2], [206, 220, 226], 0.7)], 5, 320 * u, 44 * u, this.scale * 0.5, "fog", { dry: 0.5, fray: 1.4 });
      field.fogBands.forEach((b, i) => {
        for (let k = 0; k < 9; k++) {
          const x = ((k / 9 + timeMs / 1000 * b.drift + i * 0.31) % 1 + 1) % 1 * 1.4 - 0.2, y = (b.y + (Math.sin(k * 7.3 + i) * 0.32) * b.h) * H;
          ctx.globalAlpha = b.alpha * 1.5 * Math.sin(Math.PI * clamp((x + 0.2) / 1.4));
          for (const [dx] of tiles) if (!unseen(x * W + dx, y, 260 * u)) this.fog!.turn(ctx, (k + i) % 5, x * W + dx, y, Math.sin(k * 3.1) * 0.05, 1 + (k % 3) * 0.3);
        }
      });
      return;
    }
    if (!field.particles.length) return;
    const pale = mix(this.painted.scene.wash[2], [214, 230, 240], 0.78), fronts = this.fronts.filter((_, i) => this.town.houses[i]!.display);
    if (rain) this.rain ??= strokes([pale], 5, 26 * u, 3.4 * u, this.scale, "rain", { dry: 0.3, taper: [0.5, 0.9] });
    else this.snow ??= new Sheet(6, 14 * u, 14 * u, this.scale * 1.5, "snow", (b, _i, x, y, rand) => dab(b, x, y, 9 * u, 7.5 * u, rand() * 3, 0.1, vary([236, 242, 246], rand, 8), { with: pale, dry: 0.05 }));
    weatherParticlesAt(field, timeMs, W, H, WEATHER_STYLES[this.theme as keyof typeof WEATHER_STYLES]).forEach((q, i) => { for (const [dx, dy] of tiles) {
      const p = view ? { ...q, x: q.x + dx, y: q.y + dy } : q;
      if (unseen(p.x, p.y, 40 * u)) continue;
      if (!p.depth && this.fronts.some((r) => p.x > r.minX && p.x < r.maxX && p.y > r.minY && p.y < r.maxY)) continue;
      const soft = particleOverDisplay(p, fronts, rain, H) ? DISPLAY_WEATHER_ALPHA : 1;
      ctx.globalAlpha = Math.min(1, p.alpha * (rain ? 1.7 : 1.15) * soft);
      if (rain) this.rain!.turn(ctx, i % 5, p.x, p.y, 1.67, p.len / (17 * u), 0.7 + (p.depth ?? 2) * 0.25);
      else this.snow!.lay(ctx, i % 6, p.x, p.y, p.radius / (3.6 * u));
    } });
  }

  private firework(ctx: Ctx, fw: NonNullable<FrameResult["firework"]>, occluded: boolean, unseen: Unseen): void {
    const { lens, town: { u } } = this, py = fw.pitchY * lens.sy, px = fw.pitchX * lens.flat.sx;
    let pair = this.sparks.get(fw.color);
    if (!pair) {
      const ink = css(fw.color), tones = [ink, mix(ink, CREAM, 0.42), this.deepen(ink)];
      pair = [
        new Sheet(18, px * 2.4, py * 2.4, this.scale, "spark", (b, i, x, y, rand) => dab(b, x, y, Math.max(px, py) * (1.35 + rand() * 0.4), Math.min(px, py) * (0.72 + rand() * 0.2), (i % 5 < 2 ? 1.57 : 0) + (rand() - 0.5) * 0.9, 0.05, vary(tones[i % 3]!, rand, 9), { with: tones[1]!, dry: 0.05 })),
        new Sheet(2, 240, 240, this.scale * 0.8, "burst", (b, _i, x, y, rand) => {
          for (let r = 26; r < 112; r += 17) for (let a = rand(); a < 6.4; a += 0.34 + 4 / r) if (rand() < 0.75) dab(b, x + Math.cos(a) * r, y + Math.sin(a) * r, 24, 6.5, a, 0, vary(tones[r < 45 ? 1 : r < 80 ? 0 : 2]!, rand, 12), { alpha: 1 - r / 150, dry: 0.4 });
        }),
      ];
      if (this.sparks.size > 3) this.sparks.clear();
      this.sparks.set(fw.color, pair);
    }
    const [spark, burst] = pair, at = (x: number, y: number) => [lens.flat.ox + x * lens.flat.sx, lens.horizon - y * lens.sy] as const;
    const behind = (x: number, y: number, reach = 60 * u) => unseen(x, y, reach) || occluded && this.fronts.some((r) => x > r.minX && x < r.maxX && y > r.minY);
    for (const s of fw.flashes) { const [x, y] = at(s.x, s.y); const r = Math.max(4 * u, s.r * lens.flat.sx); ctx.globalAlpha = clamp(s.a) * 0.6; if (!behind(x, y, r * 1.2)) burst.lay(ctx, 0, x, y, r / 100); }
    fw.rockets.forEach((s, i) => { const [x, y] = at(s.x, s.y); if (s.a > 0.02 && !behind(x, y)) { ctx.globalAlpha = clamp(s.a); spark.turn(ctx, i % 18, x, y, 0, s.r * 0.8, s.r * 1.3); } });
    fw.sparks.forEach((s, i) => { const [x, y] = at(s.x, s.y); if (s.a > 0.02 && !behind(x, y)) { ctx.globalAlpha = clamp(s.a); const n = Math.imul(i + 3, 0x9e3779b1) >>> 16; spark.lay(ctx, n % 18, x + ((n >> 5 & 15) / 15 - 0.5) * px * 0.36, y + ((n >> 9 & 15) / 15 - 0.5) * py * 0.36, s.r); } });
  }
}
