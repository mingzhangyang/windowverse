import type { Material } from "../city/city";
import type { Theme } from "../themes/themes";
import { hexToRgb } from "./renderMath";

interface LightProfile {
  keyX: number; key: string; sky: string; bounce: string;
  exposure: number; fill: number; floor: number; contrast: number; spill: number;
}

// Lighting is a property of the scene, not a random light on each tower.
// Celestial themes use the actual moon X; the overcast themes use a broad
// off-axis city key. The direction is expressed in normalized screen space.
export const LIGHTING_PROFILES: Readonly<Record<Theme["id"], LightProfile>> = {
  "midnight-gold": { keyX: .82, key: "#c6bfae", sky: "#304862", bounce: "#b78757", exposure: .12, fill: .10, floor: .065, contrast: .22, spill: .82 },
  "neon-future": { keyX: .20, key: "#91c2ce", sky: "#383855", bounce: "#9b648b", exposure: .11, fill: .10, floor: .065, contrast: .25, spill: .76 },
  "moonlit-city": { keyX: .68, key: "#c8d3de", sky: "#354658", bounce: "#546577", exposure: .14, fill: .09, floor: .035, contrast: .24, spill: .80 },
  "winter-letter": { keyX: .20, key: "#ccc5cb", sky: "#485369", bounce: "#ba8c6b", exposure: .09, fill: .11, floor: .075, contrast: .14, spill: .88 },
  "harbor-lights": { keyX: .15, key: "#aac3bf", sky: "#29474b", bounce: "#aa8353", exposure: .10, fill: .10, floor: .065, contrast: .24, spill: .78 },
  "minimal-noir": { keyX: .78, key: "#aaaaaa", sky: "#181818", bounce: "#111111", exposure: .035, fill: .035, floor: 0, contrast: .30, spill: .65 },
  "painted-night": { keyX: .30, key: "#9fd2d8", sky: "#1f6476", bounce: "#d39a52", exposure: .13, fill: .14, floor: .09, contrast: .16, spill: .90 },
  "starry-night": { keyX: .84, key: "#9fb4d8", sky: "#2a4a96", bounce: "#c89a48", exposure: .11, fill: .12, floor: .07, contrast: .20, spill: .86 },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function blendHex(a: string, b: string, amount: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i]! - v) * amount).toString(16).padStart(2, "0")).join("");
}

export interface ArchitectureLight {
  top: string; bottom: string; side: string; roof: string;
  keyRgb: string; right: boolean; sheen: number; shadow: number;
  sideShadow: number; sideRim: number; roofRim: number;
}

/** One bounded evaluation per building while baking the structure. The
 * base materials and user-selected emission colours are never mutated. */
export function architectureLight(theme: Theme, material: Material, center: number, display: boolean): ArchitectureLight {
  const p = LIGHTING_PROFILES[theme.id], mat = theme.materials[material];
  const keyX = theme.moon.visible ? theme.moon.x : p.keyX;
  const dx = keyX - center;
  const reach = 1 / (1 + 3 * dx * dx);
  const right = dx >= 0;
  const sideFacing = clamp(.5 + dx * 1.7, 0, 1);
  const response = material === "glass" ? 1.10 : material === "metal" ? .86 : .68;
  const protect = display ? .65 : 1;
  const direct = p.exposure * reach * response * protect;
  const top = blendHex(blendHex(mat.top, p.sky, p.fill), p.key, direct);
  const bottom = blendHex(mat.bottom, p.bounce, p.floor * protect);
  const side = blendHex(blendHex(mat.bottom, p.sky, p.fill), p.key, direct * sideFacing * .72);
  return { top, bottom, side, roof: blendHex(top, p.key, direct * .25),
    keyRgb: hexToRgb(p.key).join(","), right,
    sheen: direct * (material === "glass" ? 1.18 : .64),
    shadow: p.contrast * (.72 + .28 * reach),
    sideShadow: .48 - .30 * sideFacing * reach,
    sideRim: .08 + .36 * sideFacing * reach,
    roofRim: .32 + .34 * reach };
}

/** Replace the old fixed left-to-right sheen with a broad source-facing
 * plane. No new gradient, overlay layer, or per-frame work. */
export function facadeSheen(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number, light: ArchitectureLight): CanvasGradient {
  const g = ctx.createLinearGradient(light.right ? x + w : x, top, light.right ? x : x + w, top + h * .3);
  g.addColorStop(0, `rgba(${light.keyRgb},${light.sheen})`);
  g.addColorStop(.40, `rgba(${light.keyRgb},${light.sheen * .18})`);
  g.addColorStop(.62, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${light.shadow})`);
  return g;
}

/** Noir stays neutral and flat: a quiet main face, one secondary plane
 * inside the original silhouette, and unchanged safe display margins. */
export function noirLight(center: number, display: boolean, monolith: boolean) {
  const reach = 1 / (1 + 3 * Math.pow(LIGHTING_PROFILES["minimal-noir"].keyX - center, 2));
  const gray = (n: number) => { const h = Math.round(n).toString(16).padStart(2, "0"); return `#${h}${h}${h}`; };
  return { body: gray(display ? 14 + 5 * reach : monolith ? 7 + 4 * reach : 9 + 3 * reach),
    plane: gray(18 + 9 * reach), accent: gray(23 + 5 * reach) };
}

/** Keep the existing single clipped text-spill sprite, but bound its
 * intensity and reach. Light from a letter follows its own colour. */
export function spillExposure(theme: Theme): number { return LIGHTING_PROFILES[theme.id].spill; }
