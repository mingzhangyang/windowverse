// Facade clarity: night glass curtain walls. Glass has no colour of its
// own at night: it is a dark mirror of the sky (deep at the top, the
// horizon glow at the foot), tinted by its coating, showing the towers
// opposite and the moon, every reflection broken a little at each floor
// because no two panes are perfectly flat. All of it is baked once into
// the structure cache; every value is a pure function of seed and size.
import type { Theme } from "../themes/themes";
import type { GlassProfile } from "../themes/facadeDirection";
import { hash01, hexToRgb } from "./renderMath";

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const triplet = (s: string) => s.split(",").map(Number) as RGB;

export interface GlassTones { top: string; bottom: string; side: string }

/** The tower's reflected-sky ramp. Exported so roofs and the side face can
 *  match the shaft they crown. */
export function glassTones(theme: Theme, profile: GlassProfile, idx: number, display = false): { stops: [number, RGB][]; tones: GlassTones } {
  const skyTop = hexToRgb(theme.sky.top) as RGB, skyUp = hexToRgb(theme.sky.upper) as RGB;
  const skyHz = hexToRgb(theme.sky.horizon) as RGB, haze = triplet(theme.haze.rgb);
  const coat = triplet(profile.coats[Math.floor(hash01(idx * 31 + 7) * profile.coats.length) % profile.coats.length]!);
  const m = profile.coatMix;
  const stops: [number, RGB][] = [
    [0, mix(mix(skyTop, skyUp, 0.7), coat, m)],
    [0.5, mix(mix(skyUp, skyHz, 0.35), coat, m * 0.9)],
    [0.85, mix(mix(skyHz, skyUp, 0.55), coat, m * 0.6)],
    // The foot reflects the far shore, not open horizon: only a hint of
    // the city glow, so the base never reads as a pale podium.
    [1, mix(mix(mix(skyHz, skyUp, 0.55), coat, m * 0.6), haze, 0.12)],
  ];
  const shade = (c: RGB, k: number): RGB => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
  const value = profile.value * (display ? profile.displayValue : 1);
  if (value !== 1) for (const st of stops) st[1] = shade(st[1], value);
  return { stops, tones: { top: css(stops[0]![1]), bottom: css(stops[3]![1]), side: css(shade(stops[1]![1], 0.55)) } };
}

export interface GlassBodyArgs {
  x: number; top: number; w: number; horizon: number;
  /** Projected floor pitch (px) and the slab gap inside it. */
  pitchY: number; gapY: number;
  /** Projected world unit (px) — sizes the floor-to-floor jitter. */
  unit: number;
  idx: number; W: number;
  /** The key light is to the right of this tower. */
  lightRight: boolean;
  display: boolean;
}

export function paintGlassBody(s: CanvasRenderingContext2D, theme: Theme, profile: GlassProfile, a: GlassBodyArgs): void {
  const { x, top, w, horizon, pitchY, idx, display } = a;
  const h = horizon - top;
  if (w <= 0 || h <= 0) return;
  const { stops } = glassTones(theme, profile, idx, display);
  const g = s.createLinearGradient(0, top, 0, horizon);
  for (const [o, c] of stops) g.addColorStop(o, css(c));
  s.fillStyle = g;
  s.fillRect(x, top, w, h);
  // Fresnel: the edge turned toward the light catches more sky; the far
  // edge falls into shadow. A broad plane, not a stripe.
  const [hr, hg, hb] = hexToRgb(theme.sky.horizon);
  const edge = s.createLinearGradient(a.lightRight ? x + w : x, 0, a.lightRight ? x : x + w, 0);
  edge.addColorStop(0, `rgba(${Math.min(255, hr + 60)},${Math.min(255, hg + 64)},${Math.min(255, hb + 70)},0.1)`);
  edge.addColorStop(0.22, "rgba(0,0,0,0)");
  edge.addColorStop(0.7, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(0,0,0,0.26)");
  s.fillStyle = edge;
  s.fillRect(x, top, w, h);
  // Every detail stays on the shaft: the last floor is usually partial
  // (heights are rows·pitch + margin), and anything past the horizon would
  // be baked into the structure cache over the water.
  const fill = (fx: number, fy: number, fw: number, fh: number) => {
    const l = Math.max(x, fx), r = Math.min(x + w, fx + fw);
    const t = Math.max(top, fy), b = Math.min(horizon, fy + fh);
    if (r > l && b > t) s.fillRect(l, t, r - l, b - t);
  };
  const pitch = Math.max(1, pitchY);
  const floors = Math.max(1, Math.ceil(h / pitch));
  const jitter = (k: number) => (hash01(k) - 0.5) * 2.2 * a.unit;
  // Reflected towers opposite: dark blocks rising from the foot, shifted a
  // little at every floor (oil-canning). Message towers keep them faint and
  // carry no reflected lights, which could be mistaken for letter cells.
  const n = 2 + Math.floor(hash01(idx * 17 + 1) * 3);
  const dark = profile.reflection * (display ? 0.55 : 1);
  for (let i = 0; i < n; i++) {
    const rx = x + hash01(idx * 101 + i * 13) * w * 0.9;
    const rw = w * (0.12 + hash01(idx * 61 + i * 7) * 0.3);
    const rTop = top + h * (0.25 + hash01(idx * 43 + i * 11) * 0.5);
    for (let f = 0; f < floors; f++) {
      const y = top + f * pitch;
      if (y + pitch < rTop) continue;
      const left = Math.max(x, rx + jitter(idx * 977 + i * 31 + f * 3));
      const right = Math.min(x + w, left + rw);
      if (right <= left) continue;
      s.fillStyle = `rgba(2,6,14,${dark.toFixed(3)})`;
      fill(left, Math.max(y, rTop), right - left, y + pitch - Math.max(y, rTop));
      if (!display && hash01(idx * 3 + i * 5 + f * 7) > 0.86) {
        s.fillStyle = "rgba(255,205,140,0.15)";
        fill(left + (right - left) * 0.3, y + pitch * 0.3, Math.max(1, (right - left) * 0.15), Math.max(1, pitch * 0.35));
      }
    }
  }
  // The moon (or the brightest sky) mirrored as a soft vertical streak,
  // fading downward and broken at each floor.
  const mx = (theme.moon.visible ? theme.moon.x : 0.7) * a.W;
  const dist = Math.abs(mx - (x + w / 2)) / a.W;
  const strength = Math.max(0, profile.streak - dist * 0.22) * (display ? 0.6 : 1);
  if (strength > 0.01) {
    const side = Math.sign(mx - x - w / 2) || 1;
    const cx = x + w * (0.5 + 0.3 * side * Math.min(1, dist * 4));
    const bw = w * 0.22;
    for (let f = 0; f < floors; f++) {
      const fall = 1 - (f / floors) * 1.3;
      if (fall <= 0) break;
      const y = top + f * pitch;
      const c = cx + jitter(idx * 389 + f * 5) * 1.4;
      const l = Math.max(x, c - bw / 2), r = Math.min(x + w, c + bw / 2);
      if (r <= l) continue;
      const hg2 = s.createLinearGradient(c - bw / 2, 0, c + bw / 2, 0);
      hg2.addColorStop(0, "rgba(220,230,245,0)");
      hg2.addColorStop(0.5, `rgba(220,230,245,${(strength * fall).toFixed(3)})`);
      hg2.addColorStop(1, "rgba(220,230,245,0)");
      s.fillStyle = hg2;
      fill(l, y, r - l, Math.max(1, pitch - Math.max(1, a.gapY * 0.5)));
    }
  }
}

/** Vision glass: darker than the frame (dark rooms behind it), a faint sky
 *  sheen at the head, and on mid-ground towers a few rooms faintly lit at
 *  two colour temperatures (2700 K / 4000 K). */
export function paintGlassPane(s: CanvasRenderingContext2D, profile: GlassProfile, x: number, y: number, w: number, h: number,
  seed: number, display: boolean): void {
  s.fillStyle = "rgba(0,4,12,0.34)";
  s.fillRect(x, y, w, h);
  s.fillStyle = "rgba(190,210,235,0.05)";
  s.fillRect(x, y, w, Math.max(Math.min(1, h), h * 0.3));
  if (display) return;
  const r = hash01(seed);
  if (r > 1 - profile.interior * 0.65) {
    s.fillStyle = "rgba(255,196,128,0.13)";
    s.fillRect(x, y + h * 0.45, w, h * 0.55);
  } else if (r > 1 - profile.interior) {
    s.fillStyle = "rgba(180,210,255,0.09)";
    s.fillRect(x, y, w, h);
  }
}

/** Crisp mullions and transoms in the actual pane gaps, a darker slab line
 *  at each floor, and a cool rim on the lit corner. `cols`/`rows` are the
 *  snapped pane spans of the tower. */
export function paintGlassFrame(s: CanvasRenderingContext2D, profile: GlassProfile, x: number, top: number, w: number, h: number,
  cols: [number, number][], rows: [number, number][], line: number, lightRight: boolean, display = false): void {
  const frame = profile.frameAlpha * (display ? profile.displayFrame : 1);
  s.fillStyle = `rgba(${profile.frameRgb},${frame})`;
  for (let i = 1; i < cols.length; i++) {
    const [px, pw] = cols[i - 1]!, [nx] = cols[i]!;
    const gap = nx - (px + pw);
    if (gap < line) continue;
    s.fillRect(Math.round(px + pw + (gap - line) / 2), top, line, h);
  }
  s.fillStyle = "rgba(0,0,0,0.3)";
  for (let i = 1; i < rows.length; i++) {
    const [py, ph] = rows[i - 1]!, [ny] = rows[i]!;
    const gap = ny - (py + ph);
    if (gap < line) continue;
    s.fillRect(x, Math.round(py + ph + (gap - line) / 2), w, line);
  }
  s.fillStyle = `rgba(${profile.frameRgb},${Math.min(0.32, profile.frameAlpha * 1.6)})`;
  s.fillRect(lightRight ? x + w - line : x, top, line, h);
}
