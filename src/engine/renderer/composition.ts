import type { City } from "../city/city";
import type { CameraTransform, LayerTransform } from "./camera";

/** One lens for all world-space geometry. A narrow stage is a wider shot,
 * not a new layout or a text-specific zoom. Preserve the existing horizontal
 * to vertical pixel-pitch ratio (including square firework dot pitch). */
export function sceneProjection(city: Pick<City, "worldWidth" | "worldHeight">, W: number, H: number, waterBand: number) {
  const aspect = W / H;
  const compact = aspect < 1.24;
  const strength = Math.max(0, Math.min(1, (1.24 - aspect) / (1.24 - 9 / 16)));
  // Preserve the existing M4 portrait readability floor (>15% of width).
  const framing = 1 - 0.16 * strength;
  return {
    scaleX: W / city.worldWidth * framing,
    scaleY: H * 0.74 / city.worldHeight * framing,
    offsetX: W * (1 - framing) / 2,
    horizon: H * (1 - waterBand),
    compact,
    framing,
  };
}

/** The narrow near shore is a low frame-edge silhouette, not a world-space
 * tower. Keep its base attached to the bottom during camera moves. Bound
 * overscan and zoom so even a clamped camera cannot expose empty borders. */
export function compactShoreTransform(cam: CameraTransform, W: number): LayerTransform {
  const ext = Math.max(40, W * 0.08);
  return {
    s: Math.max(1, Math.min(1.10, 1 + (cam.zoom - 1) * 1.15)),
    tx: Math.max(-ext * 0.5, Math.min(ext * 0.5, cam.panX * W * 1.15)),
    ty: 0,
  };
}
