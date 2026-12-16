import type { CityComposition, RailProfile } from "../city/cityBlueprint";
import type { SceneGeom } from "./sceneGeometry";
import type { Stroke } from "./gl/glStreet";

const ink = [0.004, 0.006, 0.022] as const;
const girder = [0.05, 0.055, 0.15] as const;
const violet = [0.62, 0.04, 0.88] as const;
const cyan = [0.03, 0.85, 1.35] as const;
const glass = [0.025, 0.22, 0.37] as const;
const silver = [0.64, 0.87, 1.3] as const;
const pink = [1.6, 0.045, 0.42] as const;

// A shallow crest between the two stations. Sample the same curve for
// each car and the deck so the train follows the grade when seeking.
export function railHeight(rail: RailProfile, u: number) {
  const dx = u - 0.5;
  return rail.y + rail.slope * dx + 0.11 * dx * dx;
}

export function neonRail(rail: RailProfile, ms: number, w: number, h: number): Stroke[] {
  const out: Stroke[] = [];
  const s = Math.min(h, w * 1.25) / 720;
  const y = (x: number) => h * railHeight(rail, x / w);
  const line = (a: number, b: number, dy: number, radius: number, colour: Stroke[5]) =>
    out.push([a, y(a) + dy * s, b, y(b) + dy * s, radius * s, colour]);

  // The deck continues beyond camera overscan. Draw each layer in full
  // before the next one to hide round joins between adjacent spans.
  for (const [offset, radius, colour] of [[4, 5, ink], [4, 2.4, girder], [0, 0.85, cyan], [8, 0.8, violet]] as const) {
    for (let i = -2; i < 26; i++) line(w * i / 24, w * (i + 1) / 24, offset, radius, colour);
  }
  for (let i = 0; i < 24; i++) {
    const x = w * (i + 0.5) / 24;
    line(x - 2 * s, x + 2 * s, 4, 0.9, silver);
  }

  // The entire three-car train clears the viewport at each wrap.
  const span = 1.2 * w + 210 * s;
  const nose = ((ms / 8000 + 0.5) % 1) * span - 0.1 * w;
  for (let i = 0; i < 3; i++) {
    const x = nose - i * 70 * s;
    const car = (a: number, b: number, dy: number, radius: number, colour: Stroke[5]) =>
      line(x + a * s, x + b * s, dy, radius, colour);
    car(-62, -9, -9, 8.5, ink);
    car(-61, -10, -10, 6.5, silver);
    car(-62, -8, -10, 4.6, glass);
    for (let j = 0; j < 6; j++) car(-60 + 9 * j, -56 + 9 * j, -10, 2.2, cyan);
    car(-64, -7, -4, 1.3, violet);
    if (i === 0) car(-6, -2, -7, 2, silver);
    if (i === 2) car(-69, -67, -7, 2, pink);
  }
  return out;
}

const colours = new Map([ink, girder, violet, cyan, glass, silver, pink].map(rgb =>
  [rgb as Stroke[5], "rgb(" + rgb.map(c => Math.round(255 * Math.sqrt(Math.min(1, c)))).join(",") + ")"] as const));

// Only the two station fronts sit above the windows. Anchor both ends
// to the projected building rectangle, including portrait framing.
export function stationFronts(shot: CityComposition, geom: SceneGeom, w: number, h: number): Stroke[] {
  const out: Stroke[] = [];
  if (!shot.rail) return out;
  const s = Math.min(h, w * 1.25) / 720;
  for (const plot of shot.skyline) {
    if (plot.district !== "interchange" || plot.role !== "landmark") continue;
    const rect = geom.buildingRects.get(plot.id)!;
    const x = rect.x, end = x + rect.w;
    const y = railHeight(shot.rail, (x + end) / (2 * w)) * h;
    const light = x < w / 2 ? pink : cyan;
    out.push(
      [x, y - 20 * s, end, y + 9 * s, 0, ink],
      [x - 4 * s, y - 20 * s, end + 4 * s, y - 20 * s, 2.4 * s, girder],
      [x - 5 * s, y - 21 * s, end + 5 * s, y - 21 * s, s, light],
      [x - 4 * s, y + 6 * s, end + 4 * s, y + 6 * s, 3 * s, girder],
      [x - 4 * s, y + 8 * s, end + 4 * s, y + 8 * s, s, violet],
      [x, y, end, y, s, cyan],
    );
    for (let i = 0; i < 5; i++) {
      const a = x + rect.w * (i + 0.15) / 5;
      out.push([a, y - 15 * s, a + rect.w * 0.13, y - 5 * s, 0, i === 2 ? light : glass]);
    }
  }
  return out;
}

export function paintRailStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.save();
  ctx.lineCap = "round";
  for (const [x, y, x2, y2, r, rgb] of strokes) {
    if (r === 0) {
      ctx.fillStyle = colours.get(rgb)!;
      ctx.fillRect(x, y, x2 - x, y2 - y);
      continue;
    }
    ctx.strokeStyle = colours.get(rgb)!;
    ctx.lineWidth = r * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}
