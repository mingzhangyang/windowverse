import type { NoirVolume } from "../city/noirArchitecture";

type Rect = { x: number; top: number; w: number; h: number };

/** Neutral, flat masses with one quiet secondary plane. No texture,
 * rooftop ornament or geometry outside the existing facade rectangle.
 * On a display building the only accents occupy its actual empty margins. */
export function paintNoirVolume(ctx: CanvasRenderingContext2D, r: Rect, display: boolean,
  kind: NoirVolume | undefined, scaleX: number, scaleY: number, firstX = 4, firstY = 5): void {
  const { x, top, w, h } = r;
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = display ? "#101010" : kind === "monolith" ? "#080808" : "#0b0b0b";
  ctx.fillRect(x, top, w, h);
  if (!display) {
    // A single shaded vertical face inside the silhouette, never an
    // extrusion into the neighbouring plot. Readable even at cover size.
    ctx.fillStyle = kind === "monolith" ? "#151515" : "#121212";
    ctx.fillRect(x + w * 0.81, top, w * 0.19, h);
    return;
  }
  // Deliberately skip thin details at very small sizes rather than
  // antialiasing a bright edge into the first column or row of text.
  const left = Math.min(w, firstX * scaleX);
  const upper = Math.min(h, firstY * scaleY);
  const side = Math.min(left * 0.40, 1.4 * scaleX);
  const cap = Math.min(upper * 0.36, 1.6 * scaleY);
  ctx.fillStyle = "#222222";
  if (left - side >= 1 && side >= 0.5) ctx.fillRect(x, top, side, h);
  if (upper - cap >= 1 && cap >= 0.5) ctx.fillRect(x, top, w, cap);
}
