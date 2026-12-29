import { mulberry32 } from "../../city/city";
import { Board, scatter } from "./board";
import { paintOil } from "./oil";
import type { Mark, Painted } from "./scene";
import { paintStarry } from "./starry";
import type { Town } from "./town";

/** Room painted beyond each edge, as a share of the picture's sides: the
 *  camera drifts by at most 2% of the frame. */
export const MARGIN = 0.03;

/** Paint the town at `scale` pixels to the picture unit. */
export function paintPicture(theme: string, town: Town, scale: number): Painted {
  const { W, H, u, horizon: hz, seed } = town, rand = mulberry32(`${seed}|painting|${theme}`);
  const b = new Board(W * (1 + 2 * MARGIN), H * (1 + 2 * MARGIN), -W * MARGIN, -H * MARGIN, rand, scale);
  const scene = (theme === "starry-night" ? paintStarry : paintOil)(b, town, rand);
  const behind = (x: number, y: number, w: number, h: number, most = 1) => {
    let n = 0;
    for (const dx of [-0.35, 0.35]) for (const dy of [-0.35, 0, 0.35]) n += Number(b.covered(x + w * dx, y + h * dy));
    return n > most;
  };
  const hidden = town.houses.map((h) => h.panes.map((p) => behind(p.x, p.y, p.w, p.h)));
  const bars: Mark[] = [], patches: Mark[] = [], deep = H - hz;
  for (let y = hz + 7 * u; y < H; y += (7.5 + rand() * 3) * u) {
    const k = (y - hz) / deep;
    for (let x = rand() * 20 * u; x < W; x += (20 + rand() * 18) * u) {
      const mark = { x, y: y + (rand() - 0.5) * 5 * u, len: (20 + k * 16 + rand() * 24) * u, width: (4.4 + k * 2 + rand() * 3) * u, angle: (rand() - 0.5) * 0.12, tone: k + (rand() - 0.5) * 0.4 < 0.3 ? 0 : k + (rand() - 0.5) * 0.4 < 0.6 ? 1 : 2, phase: rand() * 6.283 };
      if (rand() > k * 0.4 && !behind(x, mark.y, mark.len, 4 * u, 0)) bars.push(mark);
    }
  }
  for (const h of town.houses) if (h.display) scatter(rand, h.x + 6 * u, h.top + 6 * u, h.x + h.w - 6 * u, hz - 6 * u, 19 * u, (x, y) => {
    // Strokes stay on their own wall.
    const upright = theme !== "starry-night" || rand() < 0.5, side = Math.min(x - h.x, h.x + h.w - x) * 1.8, len = Math.min((26 + rand() * 26) * u, upright ? 60 * u : side);
    if (len > 9 * u && side > 12 * u && y - len / 2 > h.top) patches.push({ x, y, len, width: (11 + rand() * 8) * u, angle: (upright ? 1.57 : 0) + (rand() - 0.5) * 0.24, tone: Math.floor(rand() * 3), phase: rand() });
  });
  return { data: b.data as Uint8ClampedArray<ArrayBuffer>, w: b.pw, h: b.ph, scene, hidden, bars, patches };
}
