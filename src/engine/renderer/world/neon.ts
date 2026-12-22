// U26f · 霓虹天轨: tower crowns (blade, split, cantilever).
//
// Materials live in neonShaders.ts (kinds 30–31). The generic grid attribute
// of kinds >= 20 tapers or pitches a box (harborVertex).
import type { NeonRoof } from "../../city/neonArchitecture";

const PANEL = 30, LIGHT = 31;

function part(batch: number[], cx: number, base: number, cz: number, width: number, height: number,
  depth: number, kind: number, pitch = 0) {
  batch.push(cx, base + height / 2, cz, kind, width, height, depth, 0,
    0, 0, pitch, 0, 0, 0, 0, 0);
}

/** One tower's crown. `x`, `z` are the footprint centre; `h` the facade top. */
export function neonBuilding(batch: number[], x: number, h: number, z: number, w: number, d: number,
  roof: NeonRoof): void {
  const front = z + d / 2;
  const side = (u: number) => x - w / 2 + (roof.facing === 1 ? u : 1 - u) * w;
  const rise = roof.rise;
  // A dark cornice with a thin lit lip.
  part(batch, x, h, z, w + 3, 1.6, d + 3, PANEL);
  part(batch, x, h + .8, front + 1.6, w + 3, .5, .4, LIGHT);
  const base = h + 1.6;
  if (roof.kind === "split") {
    const left = side(.08), mid = side(.5), right = side(.94);
    const tier = (a: number, b: number, top: number) => {
      const cx = (a + b) / 2, width = Math.abs(b - a);
      if (top <= base) return;
      part(batch, cx, base, z, width, top - base, d * .86, PANEL);
      part(batch, cx, top - .5, front - d * .07 + .3, width, 1, .4, LIGHT);
    };
    tier(left, mid, Math.max(base + 5, h + rise * .58));
    tier(mid, right, Math.max(base + 5, h + rise));
    return;
  }
  if (roof.kind === "cantilever") {
    // A thin sky deck across the whole plot.
    const thick = Math.max(2, rise * .4);
    part(batch, x, base, z, w, thick, d, PANEL);
    part(batch, x, base + thick - .5, front + .3, w, 1, .4, LIGHT);
    return;
  }
  // Blade: a single pitch rising from half height at one end to full
  // height at the other. The slab is as tall as the crown plus a metre,
  // centred so its lower edge stays inside the tower under the roof.
  const near = side(.06), far = side(.94);
  const slope = rise * .5 / (far - near) * (roof.facing === 1 ? 1 : -1);
  const centre = (near + far) / 2, topCentre = h + rise * .75, tall = rise + 1;
  part(batch, centre, topCentre - tall, z, Math.abs(far - near), tall, d * .86, PANEL, slope);
  part(batch, centre, topCentre - .7, front - d * .07 + .3, Math.abs(far - near), 1, .4, LIGHT, slope);
}
