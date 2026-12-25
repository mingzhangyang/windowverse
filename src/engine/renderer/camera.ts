// Camera system (spec §8.6). A camera transform is {zoom, panX, panY} where
// pan is expressed as a fraction of the viewport (x of width, y of height).
// cameraAt() is a pure function of show progress — seeking stays exact.
// The renderer scales zoom/pan by each layer's parallax factor (§4.2).
//
// HARD RULE (§8.6): camera motion must never crop the text currently on
// display. fitCameraToBounds() clamps a requested transform so the text
// bounds stay inside the safe frame; the renderer applies it to the display
// layer and derives every other layer from the clamped result.

export type CameraMode =
  | "fixed"
  | "push-in"
  | "pull-out"
  | "slow-zoom-out"
  | "pan"
  | "rise";

export const CAMERA_MODES: readonly CameraMode[] = [
  "fixed",
  "push-in",
  "pull-out",
  "slow-zoom-out",
  "pan",
  "rise",
];

export function isCameraMode(v: string): v is CameraMode {
  return (CAMERA_MODES as readonly string[]).includes(v);
}

export interface CameraTransform {
  zoom: number;
  /** horizontal pan, fraction of viewport width (scene shifts by this much) */
  panX: number;
  /** vertical pan, fraction of viewport height (positive = scene moves down) */
  panY: number;
}

export const IDENTITY_CAMERA: CameraTransform = { zoom: 1, panX: 0, panY: 0 };

// Quintic easing has zero velocity AND acceleration at both endpoints.
export const easeInOut = (p: number): number => {
  const t = Math.min(1, Math.max(0, p));
  return t * t * t * (t * (6 * t - 15) + 10);
};

/**
 * Camera transform at show progress p ∈ [0,1].
 * - fixed: identity throughout.
 * - pull-out / slow-zoom-out (§19 ending): starts framed 6% tighter, eases
 *   back to the full frame.
 * - push-in: the mirror image — eases 7% into the frame.
 * - pan: slow horizontal travel across the frame at constant full framing.
 * - rise: gentle vertical travel (camera rises, scene drifts down then settles).
 * `amount` scales the excursion (theme-tunable, 0 disables motion).
 */
export function cameraAt(mode: CameraMode, progress: number, amount = 1): CameraTransform {
  const p = Math.min(1, Math.max(0, progress));
  const e = easeInOut(p);
  const a = Math.max(0, amount);
  switch (mode) {
    case "push-in":
      return { zoom: 1 + 0.07 * a * e, panX: 0, panY: 0 };
    case "pull-out":
    case "slow-zoom-out":
      return { zoom: 1 + 0.06 * a * (1 - e), panX: 0, panY: 0 };
    case "pan":
      return { zoom: 1 + 0.02 * a, panX: (e - 0.5) * 0.056 * a, panY: 0 };
    case "rise":
      return { zoom: 1 + 0.02 * a, panX: 0, panY: (e - 0.5) * 0.03 * a };
    case "fixed":
    default:
      return { ...IDENTITY_CAMERA };
  }
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A layer transform in screen space: p' = anchor + (p - anchor) * s + t. */
export interface LayerTransform {
  s: number;
  tx: number;
  ty: number;
}

export function layerTransform(
  cam: CameraTransform,
  factor: number,
  viewportW: number,
  viewportH: number,
): LayerTransform {
  return {
    s: 1 + (cam.zoom - 1) * factor,
    tx: cam.panX * viewportW * factor,
    ty: cam.panY * viewportH * factor,
  };
}

/** Where the stage ends in a layer's own coordinates (left, right, bottom),
 *  plus a pixel of antialiasing: anything beyond is invisible. */
export function layerView(cam: CameraTransform, factor: number, W: number, H: number, horizon: number): [number, number, number] {
  const { s, tx, ty } = layerTransform(cam, factor, W, H), half = (W / 2 + 1) / s, mid = W / 2 - tx / s;
  return [mid - half, mid + half, horizon + (H + 1 - horizon - ty) / s];
}

export function transformBounds(
  b: Bounds,
  t: LayerTransform,
  anchorX: number,
  anchorY: number,
): Bounds {
  const xs = [b.minX, b.maxX].map((x) => anchorX + (x - anchorX) * t.s + t.tx);
  const ys = [b.minY, b.maxY].map((y) => anchorY + (y - anchorY) * t.s + t.ty);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/**
 * Clamp a layer transform so `bounds` (untransformed screen-space text
 * bounds) stay inside the safe frame [margin, W-margin] × [margin, H-margin]
 * after transformation around (anchorX, anchorY). If the bounds are too
 * large for the frame at the requested scale, the scale is first reduced
 * by the exact fit factor (floored at 0.5×); translation is then corrected
 * edge by edge. Pure and deterministic. Returns the effective transform +
 * whether clamping bit.
 */
export function fitLayerTransformToBounds(
  bounds: Bounds,
  t: LayerTransform,
  anchorX: number,
  anchorY: number,
  W: number,
  H: number,
  margin: number,
): { transform: LayerTransform; clamped: boolean } {
  let { s, tx, ty } = t;
  let clamped = false;
  const tb = transformBounds(bounds, { s, tx, ty }, anchorX, anchorY);
  const bw = tb.maxX - tb.minX;
  const bh = tb.maxY - tb.minY;
  const availW = Math.max(1, W - margin * 2);
  const availH = Math.max(1, H - margin * 2);
  if (bw > availW || bh > availH) {
    // Exact fit: transformed bounds scale linearly with s, so the scale
    // that fits is s × min(availW/bw, availH/bh). Floored at 0.5× — bounds
    // larger than twice the frame cannot be saved by scaling alone and
    // fall through to best-effort translation below.
    const fit = Math.min(availW / bw, availH / bh);
    const sFit = Math.max(0.5, s * fit);
    if (sFit < s) {
      tx *= sFit / s;
      ty *= sFit / s;
      s = sFit;
      clamped = true;
    }
  }
  const tb2 = transformBounds(bounds, { s, tx, ty }, anchorX, anchorY);
  if (tb2.minX < margin) { tx += margin - tb2.minX; clamped = true; }
  if (tb2.minY < margin) { ty += margin - tb2.minY; clamped = true; }
  const tb3 = transformBounds(bounds, { s, tx, ty }, anchorX, anchorY);
  if (tb3.maxX > W - margin) { tx -= tb3.maxX - (W - margin); clamped = true; }
  if (tb3.maxY > H - margin) { ty -= tb3.maxY - (H - margin); clamped = true; }
  return { transform: { s, tx, ty }, clamped };
}

/** Recover an effective camera from a (possibly clamped) display-layer
 *  transform so sibling layers stay consistent with the display layer. */
export function cameraFromLayerTransform(
  t: LayerTransform,
  factor: number,
  viewportW: number,
  viewportH: number,
): CameraTransform {
  if (factor === 0) return { ...IDENTITY_CAMERA };
  return {
    zoom: 1 + (t.s - 1) / factor,
    panX: viewportW ? t.tx / (viewportW * factor) : 0,
    panY: viewportH ? t.ty / (viewportH * factor) : 0,
  };
}

/** Opening crop of the fully composited stage. Log scale keeps the last
 * part of the pull-back readable as the skyline comes into view. */
export function openingZoom(progress: number): number {
  return 18 ** (1 - easeInOut((progress - .12) / .78));
}

/** One camera track across all pages. A loop returns to its entry pose
 * before the hold, so wrapping the content clock never cuts the camera. */
export function letterCameraAt(
  p: number, limits: { maxZoom: number; maxPanX: number; maxPanY: number }, loop: boolean,
): CameraTransform {
  const pan = easeInOut(p / .42);
  const push = easeInOut((p - .36) / .32);
  const rise = easeInOut((p - .62) / .28);
  const weight = loop ? 1 - easeInOut((p - .72) / .23) : 1;
  return {
    zoom: 1 + (limits.maxZoom - 1) * (.4 * pan + .6 * push) * weight,
    panX: limits.maxPanX * (pan - .65 * push) * weight,
    panY: limits.maxPanY * rise * weight,
  };
}
