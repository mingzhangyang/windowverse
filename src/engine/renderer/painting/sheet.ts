// Small strokes, painted once and laid down every frame.
import { mulberry32 } from "../../city/city";
import { createCanvas, type CanvasLike } from "../canvasFactory";
import { Board, dab, mix, vary, type Rand, type Rgb, type StrokeStyle } from "./board";

type Ctx = CanvasRenderingContext2D;

/** Copy painted pixels onto a canvas of their own. */
export function toCanvas(data: Uint8ClampedArray, w: number, h: number): CanvasLike {
  const c = createCanvas(w, h), ctx = c.getContext("2d") as Ctx, image = ctx.createImageData(w, h);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  return c;
}

/** A row of `n` tiles, each `w` × `h` picture units, painted at `scale`. */
export class Sheet {
  private readonly canvas: CanvasLike;
  private readonly tw: number;
  private readonly th: number;
  constructor(readonly n: number, readonly w: number, readonly h: number, scale: number, seed: string, paint: (b: Board, i: number, x: number, y: number, rand: Rand) => void) {
    const rand = mulberry32(seed), tw = this.tw = Math.max(2, Math.ceil(w * scale)), th = this.th = Math.max(2, Math.ceil(h * scale));
    // Rows of tiles: one long strip would pass the size a canvas may have.
    const cols = Math.min(n, Math.max(1, Math.floor(2048 / tw))), rows = Math.ceil(n / cols), c = createCanvas(tw * cols, th * rows), ctx = c.getContext("2d") as Ctx;
    for (let i = 0; i < n; i++) {
      const b = new Board(tw / scale, th / scale, -tw / scale / 2, -th / scale / 2, rand, scale);
      paint(b, i, 0, 0, rand);
      const image = ctx.createImageData(tw, th);
      image.data.set(b.data);
      ctx.putImageData(image, i % cols * tw, Math.floor(i / cols) * th);
    }
    this.canvas = c;
    this.cols = cols;
  }
  private readonly cols: number;
  /** Lay tile `i` centred on (x, y), at `sx`, `sy` times its size. */
  lay(ctx: Ctx, i: number, x: number, y: number, sx = 1, sy = sx): void {
    const w = this.w * sx, h = this.h * sy, { tw, th, cols } = this;
    ctx.drawImage(this.canvas as HTMLCanvasElement, i % cols * tw, Math.floor(i / cols) * th, tw, th, x - w / 2, y - h / 2, w, h);
  }
  /** The same, turned. */
  turn(ctx: Ctx, i: number, x: number, y: number, angle: number, sx = 1, sy = sx): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    this.lay(ctx, i, 0, 0, sx, sy);
    ctx.restore();
  }
}

/** Horizontal strokes, `kinds` of each colour. */
export function strokes(colors: readonly Rgb[], kinds: number, len: number, width: number, scale: number, seed: string, style: StrokeStyle = {}): Sheet {
  return new Sheet(colors.length * kinds, len * 1.2, width * 1.7, scale, seed, (b, i, x, y, rand) => {
    const c = colors[Math.floor(i / kinds)]!;
    dab(b, x, y, len * (0.9 + rand() * 0.1), width * (0.9 + rand() * 0.15), 0, (rand() - 0.5) * 0.08, vary(c, rand, 10), { with: vary(mix(c, [255, 244, 214], 0.2), rand, 10), dry: 0.3, ...style });
  });
}
