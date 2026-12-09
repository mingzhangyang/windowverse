// PROTOTYPE (not for commit): night glass curtain wall.
import type { Theme } from "../themes/themes";
import { hash01, hexToRgb } from "./renderMath";

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as RGB;
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export interface GlassGrid { firstX: number; firstY: number; cols: number; rows: number; winW: number; winH: number; gapX: number; gapY: number }

/** Body: a dark mirror. Upper floors reflect the deep sky, lower floors the
 *  horizon glow; a coating tint varies per tower; neighbours and the moon
 *  are reflected and broken floor by floor (panes are never perfectly flat). */
export function paintGlassBody(s: CanvasRenderingContext2D, x: number, top: number, w: number, horizon: number,
  theme: Theme, idx: number, W: number, sx: number, sy: number, grid: GlassGrid, display: boolean): void {
  const h = horizon - top;
  const skyTop = hexToRgb(theme.sky.top) as RGB, skyUp = hexToRgb(theme.sky.upper) as RGB, skyHz = hexToRgb(theme.sky.horizon) as RGB;
  const haze = theme.haze.rgb.split(",").map(Number) as RGB;
  // Coating: per tower a slight teal / blue / bronze shift.
  const k = hash01(idx * 31 + 7);
  const coat: RGB = k < 0.4 ? [18, 58, 78] : k < 0.75 ? [22, 40, 92] : [26, 34, 52];
  const g = s.createLinearGradient(0, top, 0, horizon);
  g.addColorStop(0, css(mix(mix(skyTop, skyUp, 0.7), coat, 0.35)));
  g.addColorStop(0.5, css(mix(mix(skyUp, skyHz, 0.35), coat, 0.3)));
  g.addColorStop(0.88, css(mix(mix(skyHz, skyUp, 0.3), coat, 0.18)));
  g.addColorStop(1, css(mix(skyHz, haze, 0.35)));
  s.fillStyle = g;
  s.fillRect(x, top, w, h);
  // Fresnel: the edge turned toward the viewer's periphery reflects more sky.
  const edge = s.createLinearGradient(x, 0, x + w, 0);
  edge.addColorStop(0, css(mix(skyHz, [200, 215, 235], 0.2), 0.10));
  edge.addColorStop(0.18, "rgba(0,0,0,0)");
  edge.addColorStop(0.75, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(0,0,0,0.28)");
  s.fillStyle = edge;
  s.fillRect(x, top, w, h);
  const pitchY = (grid.winH + grid.gapY) * sy;
  const floors = Math.max(1, Math.ceil(h / Math.max(1, pitchY)));
  // Reflected neighbour towers: dark blocks rising from the foot, each floor
  // shifted ±1px (oil-canning) so the reflection reads as glass, not paint.
  const n = 2 + Math.floor(hash01(idx * 17 + 1) * 3);
  for (let i = 0; i < n; i++) {
    const rx = x + hash01(idx * 101 + i * 13) * w * 0.9;
    const rw = w * (0.12 + hash01(idx * 61 + i * 7) * 0.3);
    const rTop = top + h * (0.25 + hash01(idx * 43 + i * 11) * 0.5);
    for (let f = 0; f < floors; f++) {
      const y = top + f * pitchY;
      if (y + pitchY < rTop) continue;
      const jx = (hash01(idx * 977 + i * 31 + f * 3) - 0.5) * 2.2 * sx;
      s.fillStyle = "rgba(2,6,14,0.30)";
      s.fillRect(Math.max(x, rx + jx), y, Math.min(rw, x + w - rx - jx), pitchY);
      // a few reflected lit windows inside the reflected tower
      if (hash01(idx * 3 + i * 5 + f * 7) > 0.86) {
        s.fillStyle = "rgba(255,205,140,0.16)";
        s.fillRect(Math.max(x, rx + jx + rw * 0.3), y + pitchY * 0.3, Math.max(1, rw * 0.15), Math.max(1, pitchY * 0.35));
      }
    }
  }
  // Moon / sky highlight: a soft vertical streak, broken per floor.
  const mx = theme.moon.visible ? theme.moon.x * W : W * 0.7;
  const dist = Math.abs(mx - (x + w / 2)) / W;
  const strength = Math.max(0, 0.16 - dist * 0.22) * (display ? 0.6 : 1);
  if (strength > 0.01) {
    const cx = x + w * (0.55 + 0.3 * Math.sign(mx - x - w / 2) * Math.min(1, dist * 4));
    const bw = w * 0.22;
    for (let f = 0; f < floors; f++) {
      const y = top + f * pitchY;
      const fall = Math.max(0, 1 - f / floors * 1.3);
      if (fall <= 0) break;
      const jx = (hash01(idx * 389 + f * 5) - 0.5) * 3 * sx;
      const hg = s.createLinearGradient(cx - bw / 2 + jx, 0, cx + bw / 2 + jx, 0);
      hg.addColorStop(0, "rgba(220,230,245,0)");
      hg.addColorStop(0.5, `rgba(220,230,245,${(strength * fall).toFixed(3)})`);
      hg.addColorStop(1, "rgba(220,230,245,0)");
      s.fillStyle = hg;
      s.fillRect(Math.max(x, cx - bw / 2 + jx), y, Math.min(bw, x + w - (cx - bw / 2 + jx)), pitchY - Math.max(1, grid.gapY * sy * 0.5));
    }
  }
}

/** Vision panes: darker than the frame (you see into dark rooms), a top-down
 *  sheen, and a few interiors faintly lit at different colour temperatures. */
export function paintGlassPane(s: CanvasRenderingContext2D, px: number, py: number, pw: number, ph: number, seed: number): void {
  s.fillStyle = "rgba(0,4,12,0.32)";
  s.fillRect(px, py, pw, ph);
  s.fillStyle = "rgba(190,210,235,0.05)";
  s.fillRect(px, py, pw, Math.max(0.6, ph * 0.3));
  const r = hash01(seed);
  if (r > 0.955) { s.fillStyle = "rgba(255,196,128,0.14)"; s.fillRect(px, py + ph * 0.45, pw, ph * 0.55); }
  else if (r > 0.935) { s.fillStyle = "rgba(180,210,255,0.10)"; s.fillRect(px, py, pw, ph); }
}

/** Crisp aluminium mullions/transoms on the frame gaps, pixel-snapped. */
export function paintGlassFrame(s: CanvasRenderingContext2D, x: number, top: number, w: number, h: number,
  sx: number, sy: number, grid: GlassGrid): void {
  const px = (grid.winW + grid.gapX) * sx, py = (grid.winH + grid.gapY) * sy;
  s.fillStyle = "rgba(170,195,220,0.16)";
  for (let c = 0; c <= grid.cols; c++) {
    const gx = Math.round(x + grid.firstX * sx + c * px - grid.gapX * sx * 0.5);
    if (gx > x && gx < x + w) s.fillRect(gx, top, 1, h);
  }
  s.fillStyle = "rgba(0,0,0,0.30)"; // slab edge seen through glass
  for (let r = 1; r <= grid.rows; r++) {
    const gy = Math.round(top + grid.firstY * sy + r * py - grid.gapY * sy * 0.5);
    if (gy < top + h) s.fillRect(x, gy, w, 1);
  }
  // rim light on the corner
  s.fillStyle = "rgba(200,220,240,0.22)";
  s.fillRect(Math.round(x), top, 1, h);
}
