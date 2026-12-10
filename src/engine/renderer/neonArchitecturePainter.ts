import { bayCells } from "../city/windowGrid";
import type { NeonRoof } from "../city/neonArchitecture";

type Point = readonly [number, number];

/** Thickness of a sky deck plate, as a fraction of the crown's rise. */
const DECK = 0.4;

// Simple, legible caps: a single-pitch blade and two flat stepped tiers.
const SPLIT: readonly Point[] = [[0.08, 1], [0.08, 0.42], [0.50, 0.42], [0.50, 0], [0.94, 0], [0.94, 1]];
const BLADE: readonly Point[] = [[0.06, 1], [0.06, 0.5], [0.94, 0], [0.94, 1]];

/** Height of a core-only (blade or split) crown above the facade top at
 * horizontal position t (0..1 across the facade), as a fraction of its
 * rise; 0 outside the crown. A mast standing on the crown starts here. */
export function neonCrownHeightAt(kind: "blade" | "split", facing: -1 | 1, t: number): number {
  const u = facing === 1 ? t : 1 - t;
  const pts = kind === "split" ? SPLIT : BLADE;
  // The roofline runs from the second point to the second last one.
  for (let i = 1; i < pts.length - 2; i++) {
    const [u0, v0] = pts[i]!, [u1, v1] = pts[i + 1]!;
    if (u >= u0 && u <= u1) return 1 - (u1 === u0 ? Math.min(v0, v1) : v0 + (v1 - v0) * (u - u0) / (u1 - u0));
  }
  return 0;
}

/** A single-pitch blade, two stepped tiers or a thin flat sky deck. The
 * deck may extend beyond its core only within the supplied original plot.
 * All polygons end at the facade top; none intersects its windows. */
export function paintNeonRoof(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, scaleY: number,
  roof: NeonRoof, wallTop: string, wallBottom: string, plot?: { x: number; w: number }): void {
  const rise = roof.rise * scaleY;
  if (rise <= 0 || w <= 0) return;
  const deck = roof.kind === "cantilever" && plot && plot.w > w && plot.x <= x && x + w <= plot.x + plot.w + 1e-8 ? plot : null;
  const left = deck?.x ?? x, span = deck?.w ?? w, y = top - rise;
  const local = (u: number) => left + (roof.facing === 1 ? u : 1 - u) * span;
  let pts: Point[];
  if (deck) {
    const a = Math.max(0, roof.facing === 1 ? (x - left) / span : (left + span - x - w) / span);
    const b = Math.min(1, a + w / span);
    // A flat plate across the plot on a short core: no hammerhead.
    pts = [[a, 1], [a, 0], [1, 0], [1, DECK], [b, DECK], [b, 1]];
  } else {
    pts = roof.kind === "split" ? [...SPLIT] : [...BLADE];
  }
  const body = ctx.createLinearGradient(left, y, left + span, top);
  body.addColorStop(0, wallTop);
  body.addColorStop(1, wallBottom);
  ctx.fillStyle = body;
  ctx.beginPath();
  pts.forEach(([u, v], i) => {
    if (i === 0) ctx.moveTo(local(u), y + v * rise);
    else ctx.lineTo(local(u), y + v * rise);
  });
  ctx.closePath();
  ctx.fill();
  // A thin cyan lip along the roofline fading into a shaded cap, clipped
  // to the exact silhouette path so the finish cannot bleed outside it.
  const seam = ctx.createLinearGradient(0, y, 0, top);
  seam.addColorStop(0, "rgba(104,218,230,0.30)");
  seam.addColorStop(Math.min(0.12, 2.5 / Math.max(rise, 1)), "rgba(104,218,230,0.05)");
  seam.addColorStop(Math.min(0.13, 2.6 / Math.max(rise, 1)), "rgba(0,0,0,0)");
  seam.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = seam;
  ctx.fill();
}

interface FacadeGrid {
  firstX: number; firstY: number; cols: number; rows: number;
  winW: number; winH: number; gapX: number; gapY: number;
}

/** Asymmetric structural spine and recessed sky-lobby bands. Compute
 * actual screen gaps using the renderer's one-pixel minimum pane size;
 * skip cramped gaps, never paint these accents across a mapped window. */
export function paintNeonFacade(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number,
  sx: number, sy: number, grid: FacadeGrid, facing: -1 | 1): void {
  if (w <= 0 || h <= 0 || sx <= 0 || sy <= 0 || grid.cols < 1 || grid.rows < 1) return;
  const firstX = grid.firstX * sx, firstY = grid.firstY * sy;
  const pitchX = (grid.winW + grid.gapX) * sx, pitchY = (grid.winH + grid.gapY) * sy;
  const paneW = Math.max(1, grid.winW * sx), paneH = Math.max(1, grid.winH * sy);
  const lastX = firstX + (grid.cols - 1) * pitchX + paneW;
  const spine = (lo: number, hi: number) => {
    lo = Math.max(0, lo); hi = Math.min(w, hi);
    if (hi - lo < 1.25) return;
    const width = Math.min((hi - lo) * 0.5, 2.2 * sx);
    ctx.fillRect(x + (lo + hi - width) / 2, top, width, h);
  };
  ctx.fillStyle = "rgba(104,194,218,0.25)";
  if (facing === 1) spine(0, firstX); else spine(lastX, w);
  const split = Math.max(1, Math.min(grid.cols - 1, Math.round(grid.cols * (facing === 1 ? 0.72 : 0.28))));
  if (split < grid.cols) spine(firstX + (split - 1) * pitchX + paneW, firstX + split * pitchX);
  // Lobby strips and asymmetric colored end caps, solely in row gaps.
  for (let step = bayCells(6, grid.winW), r = step - 1; r < grid.rows; r += step) {
    const lo = Math.max(0, firstY + (r - 1) * pitchY + paneH);
    const hi = Math.min(h, firstY + r * pitchY);
    if (hi - lo < 1.25) continue;
    const band = (hi - lo) * 0.65, yy = top + (lo + hi - band) / 2;
    ctx.fillStyle = "rgba(0,0,0,0.36)";
    ctx.fillRect(x, yy, w, band);
    ctx.fillStyle = "rgba(104,218,230,0.26)";
    ctx.fillRect(x + (facing === 1 ? 0.04 : 0.68) * w, yy, w * 0.28, band * 0.40);
    ctx.fillStyle = "rgba(207,108,181,0.22)";
    ctx.fillRect(x + (facing === 1 ? 0.84 : 0.04) * w, yy, w * 0.12, band * 0.40);
  }
  ctx.fillStyle = "rgba(104,194,218,0.30)";
  ctx.fillRect(x, top, w, Math.min(h, firstY * 0.48));
}
