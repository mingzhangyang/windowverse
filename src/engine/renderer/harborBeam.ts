import type { Building } from "../city/city";
import type { SceneGeom } from "./sceneGeometry";

/** Lens position of the lighthouse beacon, or null when no lighthouse is on screen. */
export function harborBeamAnchor(buildings: readonly Building[], geom: Pick<SceneGeom, "buildingRects" | "scaleY">) {
  const tower = buildings.find(b => b.harborRoof?.kind === "lighthouse");
  const rect = tower?.harborRoof && geom.buildingRects.get(tower.id);
  if (!tower?.harborRoof || !rect) return null;
  return { x: rect.x + rect.w / 2, y: rect.top - tower.harborRoof.rise * geom.scaleY * 0.78 };
}

// One revolution per eight seconds. Signed projected length changes with
// azimuth, while the lens brightens only when it points toward the viewer.
export function harborBeam(ms: number, width: number, height: number) {
  const angle = ms / 1000 * (Math.PI * 2 / 8);
  const side = Math.sin(angle);
  return {
    length: Math.abs(side) * width * 0.32 + 1,
    direction: side >= 0 ? 1 : -1,
    halfWidth: height * 0.012,
    intensity: 0.35 + 0.65 * Math.abs(side),
    facing: Math.max(0, Math.cos(angle)),
  };
}

export function paintHarborBeam(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, ms: number) {
  const { length, direction, halfWidth, intensity, facing } = harborBeam(ms, width, height);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(direction, 1);
  ctx.globalCompositeOperation = "lighter";
  const beam = ctx.createLinearGradient(0, 0, length, 0);
  beam.addColorStop(0, "rgba(255,207,126,0.32)");
  beam.addColorStop(0.65, "rgba(255,222,169,0.10)");
  beam.addColorStop(1, "rgba(255,222,169,0)");
  ctx.fillStyle = beam;
  ctx.globalAlpha = intensity / 4;
  // Layer narrow wedges for a soft edge without a full-screen blur.
  for (const spread of [0.45, 0.8, 1.2, 1.8]) {
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.lineTo(length, -length * 0.012 - halfWidth * spread);
    ctx.lineTo(length, -length * 0.012 + halfWidth * spread);
    ctx.lineTo(0, 1);
    ctx.fill();
  }
  const radius = height * (0.052 + 0.032 * facing);
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  halo.addColorStop(0, "#ffe5b0");
  halo.addColorStop(0.24, "rgba(255,196,95,0.34)");
  halo.addColorStop(1, "rgba(255,170,61,0)");
  ctx.globalAlpha = 0.48 + 0.52 * facing ** 12;
  ctx.fillStyle = halo;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
}
