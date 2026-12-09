import type { Theme } from "../themes/themes";
import type { ArtDirection } from "../themes/artDirection";
import { hashSeed, mulberry32 } from "../city/city";
import { createCanvas, type CanvasLike } from "./canvasFactory";
import { hash01, hexToRgb } from "./renderMath";

interface SkyProfile {
  /** Low, optically thin cloud sheets, measured in sky-relative coordinates. */
  band: number; spread: number; cover: number; opacity: number;
  stretch: number; stars: number; glow: number;
}

export const SKY_PROFILES: Readonly<Record<Theme["id"], SkyProfile>> = {
  "midnight-gold": { band: .48, spread: .24, cover: .46, opacity: .22, stretch: 1.7, stars: .74, glow: .76 },
  "neon-future": { band: .56, spread: .39, cover: .38, opacity: .26, stretch: 1.4, stars: .25, glow: .70 },
  "moonlit-city": { band: .40, spread: .29, cover: .41, opacity: .25, stretch: 2.1, stars: .60, glow: .85 },
  "winter-letter": { band: .48, spread: .43, cover: .36, opacity: .28, stretch: 1.6, stars: .31, glow: .77 },
  "harbor-lights": { band: .63, spread: .23, cover: .45, opacity: .22, stretch: 2.4, stars: .63, glow: .73 },
  "minimal-noir": { band: .50, spread: .20, cover: .50, opacity: 0, stretch: 1, stars: .35, glow: 0 },
  "painted-night": { band: .52, spread: .40, cover: .40, opacity: .20, stretch: 1.5, stars: .40, glow: .80 },
  "starry-night": { band: .46, spread: .30, cover: .30, opacity: .10, stretch: 1.3, stars: .30, glow: .82 },
};

function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function mix(a: number[], b: number[], t: number): string {
  return a.map((v, i) => Math.round(lerp(v, b[i]!, t))).join(",");
}
function noise(seed: number, x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const key = seed ^ Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  const at = (dx: number, dy: number) => hash01(seed ^ Math.imul(ix + dx, 374761393) ^ Math.imul(iy + dy, 668265263));
  return lerp(lerp(hash01(key), at(1, 0), fx), lerp(at(0, 1), at(1, 1), fx), fy);
}

/** Continuous, non-tiled field. x is measured in sky-height units so cloud
 * width does not stretch with the viewport. No animated noise or sprite drift. */
export function cloudDensity(seed: number, x: number, y: number, p: SkyProfile): number {
  if (p.opacity === 0) return 0;
  const u = x * 2.6 / p.stretch, v = y * 7;
  const warp = noise(seed ^ 9127, u * .48, v * .38) - .5;
  const n = .60 * noise(seed, u + warp, v + warp * 1.5)
    + .27 * noise(seed ^ 8263, u * 2.07, v * 1.92 + warp)
    + .13 * noise(seed ^ 5209, u * 4.3, v * 3.7);
  const sheet = Math.exp(-Math.pow((y - p.band - warp * .16) / p.spread, 2));
  return smooth((n - p.cover) / .34) * sheet * smooth((1 - y) / .12);
}

/** One bounded temporary tile, baked into the existing static layer. Mock
 * recording contexts without pixel APIs retain the vector background. */
function raster(w: number, h: number, fill: (data: Uint8ClampedArray) => void): CanvasLike | null {
  const c = createCanvas(w, h), ctx = c.getContext("2d");
  if (typeof ctx.createImageData !== "function" || typeof ctx.putImageData !== "function") return null;
  const im = ctx.createImageData(w, h);
  fill(im.data);
  ctx.putImageData(im, 0, 0);
  return c;
}
function blit(s: CanvasRenderingContext2D, tile: CanvasLike, x: number, y: number, w: number, h: number): void {
  s.save(); s.translate(x, y); s.scale(w / tile.width, h / tile.height);
  s.drawImage(tile as unknown as CanvasImageSource, 0, 0); s.restore();
}

/** Base, low horizon glow and cloud sheets only. Celestial objects are a
 * separate pass so the isolated U13b AI plate can replace exactly this pass. */
export function paintAtmosphericSky(s: CanvasRenderingContext2D, seed: number, W: number, H: number, horizon: number, theme: Theme, art: ArtDirection): void {
  const p = SKY_PROFILES[theme.id];
  const top = hexToRgb(theme.sky.top), upper = hexToRgb(theme.sky.upper), low = hexToRgb(theme.sky.horizon);
  const grad = s.createLinearGradient(0, 0, 0, horizon);
  for (let i = 0; i <= 12; i++) {
    const v = i / 12;
    // Slowly opening zenith, accelerating toward the bright, humid horizon.
    const rgb = v < .55 ? mix(top, upper, Math.pow(v / .55, 1.35))
      : mix(upper, low, Math.pow((v - .55) / .45, 1.45));
    grad.addColorStop(v, `rgb(${rgb})`);
  }
  s.fillStyle = grad; s.fillRect(0, 0, W, H);
  if (art.skyGlowAlpha * p.glow > 0) {
    const cx = W * art.skyGlowX, cy = horizon + H * .06;
    const r = Math.max(H * .51, W * .44), a = art.skyGlowAlpha * p.glow;
    const glow = s.createRadialGradient(cx, cy, 0, cx, cy, r);
    glow.addColorStop(0, `rgba(${theme.haze.rgb},${a})`);
    glow.addColorStop(.40, `rgba(${theme.haze.rgb},${a * .40})`);
    glow.addColorStop(.75, `rgba(${theme.haze.rgb},${a * .09})`);
    glow.addColorStop(1, `rgba(${theme.haze.rgb},0)`);
    s.fillStyle = glow; s.fillRect(0, 0, W, horizon);
  }
  if (!p.opacity) return;
  const salt = hashSeed(`${seed}|u14b-cloud|${theme.id}`);
  const tw = Math.max(64, Math.min(240, Math.round(W / horizon * 112))), th = 112;
  const tint = hexToRgb(theme.clouds.tint);
  const tile = raster(tw, th, data => {
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const v = (y + .5) / th, u = (x + .5) / tw * W / horizon;
      const d = cloudDensity(salt, u, v, p);
      const i = (y * tw + x) * 4;
      const light = .18 + v * .16 + .23 * (1 - d);
      for (let k = 0; k < 3; k++) data[i + k] = Math.round(lerp(upper[k]!, tint[k]!, light));
      data[i + 3] = Math.round(255 * d * p.opacity);
    }
  });
  if (tile) blit(s, tile, 0, 0, W, horizon);
}

/** Unchanged celestial geometry (including the firework moon exclusion).
 * Stars fade toward the horizon and through cloud density; the lit moon is
 * a small sphere with a soft terminator and continuous albedo, not stickers. */
export function paintCelestial(s: CanvasRenderingContext2D, seed: number, W: number, H: number, horizon: number, theme: Theme): void {
  const p = SKY_PROFILES[theme.id], salt = hashSeed(`${seed}|u14b-cloud|${theme.id}`);
  const rnd = mulberry32(`${seed}|u14b-stars|${theme.id}`);
  const m = theme.moon, mx = W * m.x, my = H * m.y, mr = Math.max(2, H * .03) * m.radius;
  s.fillStyle = "#dfe8ff";
  for (let i = 0; i < theme.stars.count; i++) {
    const x = rnd() * W, v = rnd() * .76, y = v * horizon;
    const power = Math.pow(rnd(), 2.4), bright = rnd() < .045;
    if (m.visible && Math.hypot(x - mx, y - my) < mr * 1.1) continue;
    const alpha = theme.stars.maxAlpha * p.stars * (.12 + .88 * power)
      * (1 - smooth(v / .83) * .82) * (1 - cloudDensity(salt, x / horizon, v, p) * .85);
    s.globalAlpha = alpha;
    const size = Math.max(.45, H * (bright ? .0018 : .0008 + power * .00035));
    s.fillRect(x, y, size, size);
  }
  s.globalAlpha = 1;
  if (!m.visible) return;
  const color = hexToRgb(m.color), haloR = mr * 3.4;
  const halo = s.createRadialGradient(mx, my, mr * .5, mx, my, haloR);
  halo.addColorStop(0, `rgba(${color.join(",")},${m.haloAlpha * .64})`);
  halo.addColorStop(.42, `rgba(${color.join(",")},${m.haloAlpha * .12})`);
  halo.addColorStop(1, `rgba(${color.join(",")},0)`);
  s.fillStyle = halo; s.fillRect(mx - haloR, my - haloR, haloR * 2, haloR * 2);
  const size = 96, angle = Math.PI * Math.min(1, Math.max(0, m.phase));
  const lx = -Math.sin(angle), lz = Math.cos(angle);
  const moon = raster(size, size, data => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1;
      const r2 = u * u + v * v, i = (y * size + x) * 4;
      if (r2 >= 1) continue;
      const z = Math.sqrt(1 - r2), light = Math.max(0, u * lx + z * lz);
      const maria = smooth((noise(7139, u * 3 + 8, v * 3 + 8) - .30) / .45);
      const albedo = .80 + .16 * maria + .045 * noise(9851, u * 18 + 24, v * 18 + 24);
      const illumination = (.15 + .85 * Math.pow(light, .40)) * albedo;
      for (let k = 0; k < 3; k++) data[i + k] = Math.round(color[k]! * illumination);
      data[i + 3] = Math.round(255 * smooth((1 - Math.sqrt(r2)) * size / 2));
    }
  });
  if (moon) blit(s, moon, mx - mr, my - mr, mr * 2, mr * 2);
  else { s.fillStyle = m.color; s.beginPath(); s.arc(mx, my, mr, 0, Math.PI * 2); s.fill(); }
}
