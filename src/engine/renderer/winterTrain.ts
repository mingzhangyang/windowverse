import type { Stroke } from "./gl/glStreet";

type Colour = Stroke[5];
const steel: Colour = [0.022, 0.034, 0.065];
const snow: Colour = [0.52, 0.64, 0.76];
const lacquer: Colour = [0.36, 0.035, 0.024];
const lit: Colour = [1, 0.55, 0.22];
const headlight: Colour = [1, 0.94, 0.8];
const tailLight: Colour = [1, 0.02, 0.01];
const dim: Colour = [0.38, 0.19, 0.09];

// Linear RGB boxes in near-shore coordinates. The train starts in view,
// clearing the entire camera overscan before the clock wraps.
export function winterTrain(ms: number, width: number, height: number, shore: number): Stroke[] {
  const s = Math.min(height, width * 1.35) / 720;
  const span = width * 1.4 + 264 * s;
  const phase = width * 0.64 + 132 * s + ms * width / 13500;
  const front = (phase % span) - width * 0.2;
  const y = shore + 6 * s;
  const out: Stroke[] = [[-width, y, width * 2, y + 3 * s, 0, steel],
    [-width, y, width * 2, y + s, 0, snow]];
  for (let i = 0; i < 3; i++) {
    const right = front - i * 88 * s;
    const box = (x: number, top: number, w: number, h: number, colour: Colour) =>
      out.push([right + x * s, y + top * s, right + (x + w) * s, y + (top + h) * s, 0, colour]);
    box(-84, -21, 84, 18, steel);
    box(-82, -22, 80, 2, snow);
    box(-84, -10, 84, 6, lacquer);
    box(-84, -9, 84, 1, snow);
    if (i < 2) box(-88, -7, 4, 2, steel);
    for (const x of [-76, -20]) box(x, -4, 12, 4, steel);
    for (let j = 0; j < 9; j++) {
      const x = -80 + 9 * j;
      box(x, -17, 6, 6, (i + j) % 4 ? lit : dim);
      if (j === 1 || j === 7) box(x, -11, 6, 7, steel);
    }
    if (i === 0) box(-3, -8, 4, 3, headlight);
    if (i === 2) box(-85, -8, 3, 2, tailLight);
  }
  return out;
}

const palette = new Map([steel, snow, lacquer, lit, dim, headlight, tailLight].map(rgb =>
  [rgb, "rgb(" + rgb.map(c => Math.round(255 * Math.sqrt(c))).join(",") + ")"] as const));

export function paintWinterTrain(ctx: CanvasRenderingContext2D, ms: number, width: number, height: number, shore: number) {
  for (const [x, y, right, bottom, , rgb] of winterTrain(ms, width, height, shore)) {
    ctx.fillStyle = palette.get(rgb)!;
    ctx.fillRect(x, y, right - x, bottom - y);
  }
}
