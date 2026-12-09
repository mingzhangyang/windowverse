import type { Theme } from "../themes/themes";
import type { ArtDirection, DistantBuilding } from "../themes/artDirection";
import { hexToRgb } from "./renderMath";

interface DepthProfile {
  far: number;
  near: number;
  focus: number;
  valley: number;
  mist: number;
}

// Only the decorative horizon is recomposed. The display grid, horizon,
// city silhouette geometry and reflection projection stay authoritative.
export const DEPTH_PROFILES: Readonly<Record<Theme["id"], DepthProfile>> = {
  "midnight-gold": { far: 1.18, near: 0.96, focus: 0.46, valley: 0.22, mist: 0.19 },
  "neon-future": { far: 1.16, near: 0.94, focus: 0.60, valley: 0.18, mist: 0.22 },
  "moonlit-city": { far: 1.14, near: 0.87, focus: 0.63, valley: 0.30, mist: 0.24 },
  "winter-letter": { far: 1.18, near: 0.90, focus: 0.42, valley: 0.20, mist: 0.23 },
  "harbor-lights": { far: 1.12, near: 0.82, focus: 0.55, valley: 0.32, mist: 0.20 },
  "minimal-noir": { far: 1.05, near: 0.90, focus: 0.50, valley: 0.23, mist: 0.12 },
  "painted-night": { far: 1.10, near: 0.88, focus: 0.50, valley: 0.26, mist: 0.21 },
  "starry-night": { far: 1.08, near: 0.86, focus: 0.48, valley: 0.28, mist: 0.16 },
};

export function distantHeight(b: DistantBuilding, profile: DepthProfile, aspect: number): number {
  const center = b.x + b.width / 2;
  const distance = Math.min(1, Math.abs(center - profile.focus) / 0.42);
  const shoulder = distance * distance * (3 - 2 * distance);
  const portrait = Math.min(1, Math.max(0.72, aspect / 1.05));
  // Receding silhouettes are more continuous; nearer ones form a valley
  // around the focal area instead of an equally tall wall of blocks.
  return b.height * (b.tier === 0 ? profile.far : profile.near * (1 - profile.valley * (1 - shoulder))) * portrait;
}

export function depthHaze(depth: number, strength: number): number {
  const far = Math.max(0, Math.min(1, (0.6 - depth) / 0.35));
  return strength * (0.40 + 0.82 * Math.pow(far, 1.35));
}

function mix(a: number[], b: number[], t: number): string {
  return a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(",");
}

// Three gradients, only while baking the existing static cache. No extra
// canvas, asset, drawImage, per-frame noise, or per-building gradient.
export function paintCinematicDepth(s: CanvasRenderingContext2D, buildings: readonly DistantBuilding[], W: number, H: number, horizon: number, theme: Theme, art: ArtDirection): void {
  const profile = DEPTH_PROFILES[theme.id];
  const upper = hexToRgb(theme.sky.upper);
  const air = hexToRgb(theme.sky.horizon);
  const distant = art.distantRgb.split(",").map(Number);
  const far = s.createLinearGradient(0, horizon - H * 0.35, 0, horizon);
  far.addColorStop(0, `rgba(${mix(upper, distant, 0.22)},${theme.silhouette ? 0.45 : 0.82})`);
  far.addColorStop(0.55, `rgba(${mix(upper, air, 0.45)},${theme.silhouette ? 0.55 : 0.86})`);
  far.addColorStop(1, `rgba(${mix(upper, air, 0.88)},0.78)`);
  const near = s.createLinearGradient(0, horizon - H * 0.35, 0, horizon);
  near.addColorStop(0, theme.farSkyline);
  near.addColorStop(0.55, theme.farSkyline);
  near.addColorStop(1, `rgba(${mix(hexToRgb(theme.sky.top), air, theme.silhouette ? 0.23 : 0.38)},0.92)`);
  for (const b of buildings) {
    const x = b.x * W;
    const bw = b.width * W;
    const bh = Math.min(horizon * 0.44, distantHeight(b, profile, W / H) * H);
    const top = horizon - bh;
    s.fillStyle = b.tier === 0 ? far : near;
    s.fillRect(x, top, bw, bh);
    if (b.roof === "step") {
      s.fillRect(x + bw * 0.18, top - bh * 0.10, bw * 0.64, bh * 0.12);
    } else if (b.roof === "deco") {
      s.fillRect(x + bw * 0.13, top - bh * 0.055, bw * 0.74, bh * 0.055);
      s.fillRect(x + bw * 0.29, top - bh * 0.10, bw * 0.42, bh * 0.045);
    } else if (b.roof === "blade") {
      const high = b.detail < 0.5 ? 0.25 : 0.75;
      s.beginPath();
      s.moveTo(x, top);
      s.lineTo(x + bw * high, top - bh * 0.10);
      s.lineTo(x + bw, top - bh * 0.025);
      s.lineTo(x + bw, top);
      s.closePath();
      s.fill();
    } else if (b.roof === "mast") {
      const mastW = Math.max(0.45, H * 0.0011);
      const mastH = bh * 0.14;
      s.fillRect(x + bw * (0.42 + 0.16 * b.detail), top - mastH, mastW, mastH);
    }
    if (b.tier === 1 && b.lamps > 0 && bw > 2) {
      s.fillStyle = `rgba(${art.distantLightRgb},${art.distantLightAlpha * 0.70})`;
      const lampW = Math.max(0.45, Math.min(bw * 0.09, H * 0.002));
      for (let k = 0; k < b.lamps; k++) {
        s.fillRect(x + bw * (0.25 + 0.30 * b.detail), top + bh * (0.26 + k * 0.24), lampW, lampW * 1.15);
      }
    }
  }
  // Air density builds gradually toward the horizon; avoid a bright band
  // floating above the shoreline. Do not paint over the foreground or text.
  const mistHeight = H * profile.mist;
  const mist = s.createLinearGradient(0, horizon - mistHeight, 0, horizon);
  mist.addColorStop(0, `rgba(${theme.haze.rgb},0)`);
  mist.addColorStop(0.48, `rgba(${theme.haze.rgb},${theme.haze.alpha * 0.15})`);
  mist.addColorStop(0.82, `rgba(${theme.haze.rgb},${theme.haze.alpha * 0.58})`);
  mist.addColorStop(1, `rgba(${theme.haze.rgb},${theme.haze.alpha})`);
  s.fillStyle = mist;
  s.fillRect(0, horizon - mistHeight, W, mistHeight);
}
